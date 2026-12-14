import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiHeader, ApiTags } from "@nestjs/swagger";
import { OrgRole } from "@prisma/client";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthUser } from "../common/decorators/current-user.decorator";
import { OrgRoles } from "../common/decorators/roles.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { OrgMembershipGuard } from "../common/guards/org-membership.guard";
import {
  CreateOrganizationDto,
  InviteMemberDto,
  UpdateMemberRoleDto,
  UpdateOrganizationDto,
} from "./dto/org.dto";
import { OrganizationsService } from "./organizations.service";

@ApiTags("organizations")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("organizations")
export class OrganizationsController {
  constructor(private readonly orgs: OrganizationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.orgs.listForUser(user.id, user.globalRole);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateOrganizationDto) {
    return this.orgs.create(user.id, dto);
  }

  @ApiHeader({ name: "x-organization-id", required: true })
  @UseGuards(OrgMembershipGuard)
  @Get(":organizationId")
  getOne(@Param("organizationId") organizationId: string) {
    return this.orgs.getOne(organizationId);
  }

  @ApiHeader({ name: "x-organization-id", required: true })
  @UseGuards(OrgMembershipGuard)
  @OrgRoles(OrgRole.OWNER, OrgRole.MANAGER)
  @Patch(":organizationId")
  update(
    @Param("organizationId") organizationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateOrganizationDto
  ) {
    return this.orgs.update(organizationId, user.id, dto);
  }

  @ApiHeader({ name: "x-organization-id", required: true })
  @UseGuards(OrgMembershipGuard)
  @Get(":organizationId/members")
  members(@Param("organizationId") organizationId: string) {
    return this.orgs.listMembers(organizationId);
  }

  @ApiHeader({ name: "x-organization-id", required: true })
  @UseGuards(OrgMembershipGuard)
  @OrgRoles(OrgRole.OWNER, OrgRole.MANAGER)
  @Post(":organizationId/invitations")
  invite(
    @Param("organizationId") organizationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: InviteMemberDto
  ) {
    return this.orgs.invite(organizationId, user.id, dto);
  }

  @ApiHeader({ name: "x-organization-id", required: true })
  @UseGuards(OrgMembershipGuard)
  @OrgRoles(OrgRole.OWNER)
  @Patch(":organizationId/members/:memberId")
  updateRole(
    @Param("organizationId") organizationId: string,
    @Param("memberId") memberId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateMemberRoleDto
  ) {
    return this.orgs.updateMemberRole(organizationId, memberId, user.id, dto);
  }

  @ApiHeader({ name: "x-organization-id", required: true })
  @UseGuards(OrgMembershipGuard)
  @OrgRoles(OrgRole.OWNER)
  @Delete(":organizationId/members/:memberId")
  removeMember(
    @Param("organizationId") organizationId: string,
    @Param("memberId") memberId: string,
    @CurrentUser() user: AuthUser
  ) {
    return this.orgs.removeMember(organizationId, memberId, user.id);
  }
}
