import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { OrgRole, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { uniqueSlug } from "../common/utils/slug";
import {
  CreateOrganizationDto,
  InviteMemberDto,
  UpdateMemberRoleDto,
  UpdateOrganizationDto,
} from "./dto/org.dto";

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  async listForUser(userId: string, globalRole: string) {
    if (globalRole === "SUPER_ADMIN") {
      return this.prisma.organization.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
        include: {
          _count: { select: { members: true, contacts: true, leads: true } },
        },
      });
    }

    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId, status: "ACTIVE" },
      include: { organization: true },
      orderBy: { createdAt: "asc" },
    });

    return memberships.map((m) => ({
      ...m.organization,
      role: m.role,
    }));
  }

  async create(userId: string, dto: CreateOrganizationDto) {
    const slug = uniqueSlug(dto.name);
    const organization = await this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: dto.name,
          slug,
          industry: dto.industry,
          category: dto.category,
        },
      });

      await tx.organizationMember.create({
        data: {
          organizationId: org.id,
          userId,
          role: "OWNER",
        },
      });

      await tx.integration.createMany({
        data: [
          { organizationId: org.id, provider: "WHATSAPP" },
          { organizationId: org.id, provider: "META" },
          { organizationId: org.id, provider: "GOOGLE" },
        ],
      });

      await tx.subscription.create({
        data: {
          organizationId: org.id,
          planCode: "trial",
          status: "trialing",
          seats: 5,
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId: org.id,
          userId,
          action: "organization.create",
          entityType: "organization",
          entityId: org.id,
        },
      });

      return org;
    });

    return { organization, role: "OWNER" };
  }

  async getOne(organizationId: string) {
    const organization = await this.prisma.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      include: {
        _count: { select: { members: true, contacts: true, leads: true } },
      },
    });
    if (!organization) throw new NotFoundException("Organization not found");
    return organization;
  }

  async update(organizationId: string, userId: string, dto: UpdateOrganizationDto) {
    const organization = await this.prisma.organization.update({
      where: { id: organizationId },
      data: dto,
    });

    await this.prisma.auditLog.create({
      data: {
        organizationId,
        userId,
        action: "organization.update",
        entityType: "organization",
        entityId: organizationId,
        metadata: dto as Prisma.InputJsonValue,
      },
    });

    return organization;
  }

  async listMembers(organizationId: string) {
    return this.prisma.organizationMember.findMany({
      where: { organizationId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            phone: true,
            createdAt: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });
  }

  async invite(organizationId: string, invitedById: string, dto: InviteMemberDto) {
    const email = dto.email.toLowerCase();
    const existingUser = await this.prisma.user.findUnique({ where: { email } });

    if (existingUser) {
      const existingMember = await this.prisma.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId,
            userId: existingUser.id,
          },
        },
      });
      if (existingMember) {
        throw new ConflictException("User is already a member");
      }

      const member = await this.prisma.organizationMember.create({
        data: {
          organizationId,
          userId: existingUser.id,
          role: dto.role,
          status: "ACTIVE",
        },
        include: {
          user: {
            select: { id: true, email: true, fullName: true, phone: true },
          },
        },
      });

      await this.prisma.auditLog.create({
        data: {
          organizationId,
          userId: invitedById,
          action: "organization.member.add",
          entityType: "organization_member",
          entityId: member.id,
        },
      });

      return { invited: false, member };
    }

    const invitation = await this.prisma.invitation.create({
      data: {
        organizationId,
        email,
        role: dto.role,
        invitedById,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    await this.prisma.auditLog.create({
      data: {
        organizationId,
        userId: invitedById,
        action: "organization.invite",
        entityType: "invitation",
        entityId: invitation.id,
        metadata: { email },
      },
    });

    return {
      invited: true,
      invitation,
      stub: true,
      message: "Email invite delivery is stubbed in Phase 2. Share the token manually.",
    };
  }

  async updateMemberRole(
    organizationId: string,
    memberId: string,
    userId: string,
    dto: UpdateMemberRoleDto
  ) {
    const member = await this.prisma.organizationMember.findFirst({
      where: { id: memberId, organizationId },
    });
    if (!member) throw new NotFoundException("Member not found");

    const updated = await this.prisma.organizationMember.update({
      where: { id: memberId },
      data: { role: dto.role },
      include: {
        user: { select: { id: true, email: true, fullName: true } },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        organizationId,
        userId,
        action: "organization.member.role_update",
        entityType: "organization_member",
        entityId: memberId,
        metadata: { role: dto.role },
      },
    });

    return updated;
  }

  async removeMember(organizationId: string, memberId: string, actorId: string) {
    const member = await this.prisma.organizationMember.findFirst({
      where: { id: memberId, organizationId },
    });
    if (!member) throw new NotFoundException("Member not found");
    if (member.role === OrgRole.OWNER) {
      const owners = await this.prisma.organizationMember.count({
        where: { organizationId, role: "OWNER", status: "ACTIVE" },
      });
      if (owners <= 1) {
        throw new ConflictException("Cannot remove the last owner");
      }
    }

    await this.prisma.organizationMember.delete({ where: { id: memberId } });
    await this.prisma.auditLog.create({
      data: {
        organizationId,
        userId: actorId,
        action: "organization.member.remove",
        entityType: "organization_member",
        entityId: memberId,
      },
    });

    return { success: true };
  }
}
