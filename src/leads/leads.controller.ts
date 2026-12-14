import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiHeader, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { OrgMembershipGuard } from "../common/guards/org-membership.guard";
import {
  CreateLeadActivityDto,
  CreateLeadDto,
  ListLeadsQueryDto,
  UpdateLeadDto,
} from "./dto/lead.dto";
import { LeadsService } from "./leads.service";

@ApiTags("leads")
@ApiBearerAuth()
@ApiHeader({ name: "x-organization-id", required: true })
@UseGuards(JwtAuthGuard, OrgMembershipGuard)
@Controller("organizations/:organizationId/leads")
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Get("pipeline")
  pipeline(@Param("organizationId") organizationId: string) {
    return this.leads.pipeline(organizationId);
  }

  @Get()
  list(
    @Param("organizationId") organizationId: string,
    @Query() query: ListLeadsQueryDto
  ) {
    return this.leads.list(organizationId, query);
  }

  @Post()
  create(
    @Param("organizationId") organizationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateLeadDto
  ) {
    return this.leads.create(organizationId, user.id, dto);
  }

  @Get(":leadId")
  getOne(
    @Param("organizationId") organizationId: string,
    @Param("leadId") leadId: string
  ) {
    return this.leads.getOne(organizationId, leadId);
  }

  @Patch(":leadId")
  update(
    @Param("organizationId") organizationId: string,
    @Param("leadId") leadId: string,
    @Body() dto: UpdateLeadDto
  ) {
    return this.leads.update(organizationId, leadId, dto);
  }

  @Post(":leadId/activities")
  addActivity(
    @Param("organizationId") organizationId: string,
    @Param("leadId") leadId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateLeadActivityDto
  ) {
    return this.leads.addActivity(organizationId, leadId, user.id, dto);
  }
}