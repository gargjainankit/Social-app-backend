import { Controller, Get, Param, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiHeader, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { OrgMembershipGuard } from "../common/guards/org-membership.guard";
import { DashboardService } from "./dashboard.service";

@ApiTags("dashboard")
@ApiBearerAuth()
@Controller("organizations")
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @ApiHeader({ name: "x-organization-id", required: true })
  @UseGuards(JwtAuthGuard, OrgMembershipGuard)
  @Get(":organizationId/dashboard")
  getDashboard(@Param("organizationId") organizationId: string) {
    return this.dashboard.getMetrics(organizationId);
  }
}