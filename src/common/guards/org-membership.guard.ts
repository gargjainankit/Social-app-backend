import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { OrgRole } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { ORG_ROLES_KEY } from "../decorators/roles.decorator";

@Injectable()
export class OrgMembershipGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user as
      | { id: string; globalRole?: string }
      | undefined;

    if (!user?.id) {
      throw new UnauthorizedException();
    }

    const organizationId =
      request.headers["x-organization-id"] ||
      request.params.organizationId ||
      request.query.organizationId;

    if (!organizationId) {
      throw new ForbiddenException("Organization context required");
    }

    if (user.globalRole === "SUPER_ADMIN") {
      request.tenant = {
        organizationId,
        role: "OWNER" as OrgRole,
        memberId: "super-admin",
      };
      return true;
    }

    const membership = await this.prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId,
          userId: user.id,
        },
      },
    });

    if (!membership || membership.status !== "ACTIVE") {
      throw new ForbiddenException("Not a member of this organization");
    }

    const allowedRoles = this.reflector.getAllAndOverride<OrgRole[]>(
      ORG_ROLES_KEY,
      [context.getHandler(), context.getClass()]
    );

    if (allowedRoles?.length && !allowedRoles.includes(membership.role)) {
      throw new ForbiddenException("Insufficient organization permissions");
    }

    request.tenant = {
      organizationId,
      role: membership.role,
      memberId: membership.id,
    };
    return true;
  }
}
