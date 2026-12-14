import { Injectable, NotFoundException } from "@nestjs/common";
import { IntegrationStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import {
  CreateConversationNoteDto,
  ListConversationsQueryDto,
  SendMessageDto,
  UpdateConversationDto,
} from "./dto/inbox.dto";

@Injectable()
export class InboxService {
  constructor(private readonly prisma: PrismaService) {}

  private async whatsAppConnected(organizationId: string) {
    const row = await this.prisma.integration.findUnique({
      where: {
        organizationId_provider: {
          organizationId,
          provider: "WHATSAPP",
        },
      },
    });
    return row?.status === IntegrationStatus.CONNECTED;
  }

  async listConversations(
    organizationId: string,
    query: ListConversationsQueryDto
  ) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 30;
    const where: Prisma.ConversationWhereInput = {
      organizationId,
      deletedAt: null,
    };

    if (query.channel) {
      where.channel = query.channel;
    }
    if (query.status) {
      where.status = query.status;
    }
    if (query.q?.trim()) {
      const q = query.q.trim();
      where.OR = [
        { tags: { has: q } },
        {
          contact: {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { phone: { contains: q } },
            ],
          },
        },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.conversation.findMany({
        where,
        orderBy: [{ lastMessageAt: "desc" }, { updatedAt: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          contact: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              tags: true,
            },
          },
          assignedTo: { select: { id: true, fullName: true } },
          messages: {
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      }),
      this.prisma.conversation.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize) || 1,
    };
  }

  async getConversation(organizationId: string, conversationId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, organizationId, deletedAt: null },
      include: {
        contact: true,
        assignedTo: { select: { id: true, fullName: true, email: true } },
        messages: {
          orderBy: { createdAt: "asc" },
          include: {
            attachments: true,
          },
        },
      },
    });

    if (!conversation) {
      throw new NotFoundException("Conversation not found");
    }

    return conversation;
  }

  async sendMessage(
    organizationId: string,
    conversationId: string,
    userId: string,
    dto: SendMessageDto
  ) {
    await this.getConversation(organizationId, conversationId);
    const waConnected = await this.whatsAppConnected(organizationId);

    const message = await this.prisma.message.create({
      data: {
        organizationId,
        conversationId,
        direction: "OUTBOUND",
        body: dto.body,
        status: waConnected ? "sent" : "queued",
        sentByUserId: userId,
        metadata: waConnected ? { whatsappStub: true } : { queued: true },
      },
    });

    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: new Date(), unreadCount: 0 },
    });

    if (waConnected) {
      await this.prisma.contact.updateMany({
        where: {
          organizationId,
          conversations: { some: { id: conversationId } },
        },
        data: { lastInteractionAt: new Date() },
      });
    }

    return message;
  }

  async updateConversation(
    organizationId: string,
    conversationId: string,
    dto: UpdateConversationDto
  ) {
    await this.getConversation(organizationId, conversationId);

    const data: Prisma.ConversationUpdateInput = {};
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.tags !== undefined) data.tags = dto.tags;
    if (dto.priority !== undefined) data.priority = dto.priority;
    if (dto.assignedToId !== undefined) {
      data.assignedTo = dto.assignedToId
        ? { connect: { id: dto.assignedToId } }
        : { disconnect: true };
    }
    if (dto.markRead) {
      data.unreadCount = 0;
    }

    return this.prisma.conversation.update({
      where: { id: conversationId },
      data,
    });
  }

  async addNote(
    organizationId: string,
    conversationId: string,
    userId: string,
    dto: CreateConversationNoteDto
  ) {
    await this.getConversation(organizationId, conversationId);

    return this.prisma.message.create({
      data: {
        organizationId,
        conversationId,
        direction: "OUTBOUND",
        body: dto.body,
        status: "note",
        sentByUserId: userId,
        metadata: { internalNote: true },
      },
    });
  }
}