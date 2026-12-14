import {
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  Post,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiHeader, ApiTags } from "@nestjs/swagger";
import { IntegrationProvider, OrgRole } from "@prisma/client";
import { OrgRoles } from "../common/decorators/roles.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { OrgMembershipGuard } from "../common/guards/org-membership.guard";
import { IntegrationsService } from "./integrations.service";

@ApiTags("integrations")
@ApiBearerAuth()
@Controller("organizations")
export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService) {}

  @ApiHeader({ name: "x-organization-id", required: true })
  @UseGuards(JwtAuthGuard, OrgMembershipGuard)
  @Get(":organizationId/integrations")
  list(@Param("organizationId") organizationId: string) {
    return this.integrations.list(organizationId);
  }

  @ApiHeader({ name: "x-organization-id", required: true })
  @UseGuards(JwtAuthGuard, OrgMembershipGuard)
  @OrgRoles(OrgRole.OWNER, OrgRole.MANAGER)
  @Post(":organizationId/integrations/:provider/connect")
  connect(
    @Param("organizationId") organizationId: string,
    @Param("provider", new ParseEnumPipe(IntegrationProvider)) provider: IntegrationProvider
  ) {
    return this.integrations.connect(organizationId, provider);
  }

  @ApiHeader({ name: "x-organization-id", required: true })
  @UseGuards(JwtAuthGuard, OrgMembershipGuard)
  @OrgRoles(OrgRole.OWNER, OrgRole.MANAGER)
  @Post(":organizationId/integrations/:provider/disconnect")
  disconnect(
    @Param("organizationId") organizationId: string,
    @Param("provider", new ParseEnumPipe(IntegrationProvider)) provider: IntegrationProvider
  ) {
    return this.integrations.disconnect(organizationId, provider);
  }

  @ApiHeader({ name: "x-organization-id", required: true })
  @UseGuards(JwtAuthGuard, OrgMembershipGuard)
  @Get(":organizationId/integrations/:provider/oauth-url")
  oauthUrl(
    @Param("organizationId") organizationId: string,
    @Param("provider", new ParseEnumPipe(IntegrationProvider)) provider: IntegrationProvider
  ) {
    return this.integrations.getOAuthUrl(organizationId, provider);
  }
}