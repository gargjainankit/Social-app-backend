import { Injectable, NotFoundException } from "@nestjs/common";
import { LeadStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import {
  CreateLeadActivityDto,
  CreateLeadDto,
  ListLeadsQueryDto,
  UpdateLeadDto,
} from "./dto/lead.dto";

const PIPELINE_STATUSES: LeadStatus[] = [
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "APPOINTMENT_SCHEDULED",
  "NEGOTIATION",
  "CONVERTED",
  "LOST",
];

@Injectable()
export class LeadsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string, query: ListLeadsQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where: Prisma.LeadWhereInput = {
      organizationId,
      deletedAt: null,
    };

    if (query.status) {
      where.status = query.status;
    }

    if (query.q?.trim()) {
      const q = query.q.trim();
      where.OR = [
        { title: { contains: q, mode: "insensitive" } },
        { notes: { contains: q, mode: "insensitive" } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.lead.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          contact: {
            select: { id: true, name: true, email: true, phone: true },
          },
          assignedTo: {
            select: { id: true, fullName: true, email: true },
          },
        },
      }),
      this.prisma.lead.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize) || 1,
    };
  }

  async pipeline(organizationId: string) {
    const leads = await this.prisma.lead.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: { updatedAt: "desc" },
      include: {
        contact: {
          select: { id: true, name: true, phone: true },
        },
        assignedTo: {
          select: { id: true, fullName: true },
        },
      },
    });

    const columns = Object.fromEntries(
      PIPELINE_STATUSES.map((status) => [status, [] as typeof leads])
    ) as Record<LeadStatus, typeof leads>;

    for (const lead of leads) {
      columns[lead.status].push(lead);
    }

    return {
      columns: PIPELINE_STATUSES.map((status) => ({
        status,
        leads: columns[status],
        count: columns[status].length,
      })),
    };
  }

  async create(organizationId: string, userId: string, dto: CreateLeadDto) {
    return this.prisma.lead.create({
      data: {
        organizationId,
        createdById: userId,
        title: dto.title,
        contactId: dto.contactId,
        source: dto.source,
        status: dto.status ?? "NEW",
        priority: dto.priority ?? 0,
        score: dto.score ?? 0,
        notes: dto.notes,
        assignedToId: dto.assignedToId,
      },
      include: {
        contact: { select: { id: true, name: true } },
      },
    });
  }

  async getOne(organizationId: string, leadId: string) {
    const lead = await this.prisma.lead.findFirst({
      where: { id: leadId, organizationId, deletedAt: null },
      include: {
        contact: true,
        assignedTo: { select: { id: true, fullName: true, email: true } },
        activities: { orderBy: { createdAt: "desc" } },
      },
    });

    if (!lead) {
      throw new NotFoundException("Lead not found");
    }

    return lead;
  }

  async update(organizationId: string, leadId: string, dto: UpdateLeadDto) {
    await this.getOne(organizationId, leadId);

    return this.prisma.lead.update({
      where: { id: leadId },
      data: {
        title: dto.title,
        contactId: dto.contactId,
        status: dto.status,
        priority: dto.priority,
        score: dto.score,
        notes: dto.notes,
        assignedToId: dto.assignedToId,
        lostReason: dto.lostReason,
        convertedAt: dto.status === "CONVERTED" ? new Date() : undefined,
      },
    });
  }

  async addActivity(
    organizationId: string,
    leadId: string,
    userId: string,
    dto: CreateLeadActivityDto
  ) {
    await this.getOne(organizationId, leadId);
    return this.prisma.leadActivity.create({
      data: {
        leadId,
        type: dto.type,
        content: dto.content,
        createdBy: userId,
      },
    });
  }
}