import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import {
  CreateContactDto,
  ListContactsQueryDto,
  UpdateContactDto,
} from "./dto/contact.dto";

@Injectable()
export class ContactsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string, query: ListContactsQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where: Prisma.ContactWhereInput = {
      organizationId,
      deletedAt: null,
    };

    if (query.tag) {
      where.tags = { has: query.tag };
    }

    if (query.q?.trim()) {
      const q = query.q.trim();
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { phone: { contains: q } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.contact.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          assignedTo: {
            select: { id: true, fullName: true, email: true },
          },
        },
      }),
      this.prisma.contact.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize) || 1,
    };
  }

  async create(
    organizationId: string,
    userId: string,
    dto: CreateContactDto
  ) {
    return this.prisma.contact.create({
      data: {
        organizationId,
        createdById: userId,
        name: dto.name,
        email: dto.email,
        phone: dto.phone,
        source: dto.source,
        tags: dto.tags ?? [],
        notes: dto.notes,
        assignedToId: dto.assignedToId,
        consentMarketing: dto.consentMarketing ?? false,
        consentWhatsapp: dto.consentWhatsapp ?? false,
      },
    });
  }

  async getOne(organizationId: string, contactId: string) {
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, organizationId, deletedAt: null },
      include: {
        identities: true,
        assignedTo: { select: { id: true, fullName: true, email: true } },
        leads: {
          where: { deletedAt: null },
          orderBy: { updatedAt: "desc" },
          take: 5,
        },
        conversations: {
          where: { deletedAt: null },
          orderBy: { lastMessageAt: "desc" },
          take: 5,
        },
      },
    });

    if (!contact) {
      throw new NotFoundException("Contact not found");
    }

    return contact;
  }

  async update(
    organizationId: string,
    contactId: string,
    dto: UpdateContactDto
  ) {
    await this.getOne(organizationId, contactId);
    return this.prisma.contact.update({
      where: { id: contactId },
      data: dto,
    });
  }

  async remove(organizationId: string, contactId: string) {
    await this.getOne(organizationId, contactId);
    return this.prisma.contact.update({
      where: { id: contactId },
      data: { deletedAt: new Date() },
    });
  }
}