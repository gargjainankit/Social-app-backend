import {
  Body,
  Controller,
  Delete,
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
import { ContactsService } from "./contacts.service";
import {
  CreateContactDto,
  ListContactsQueryDto,
  UpdateContactDto,
} from "./dto/contact.dto";

@ApiTags("contacts")
@ApiBearerAuth()
@ApiHeader({ name: "x-organization-id", required: true })
@UseGuards(JwtAuthGuard, OrgMembershipGuard)
@Controller("organizations/:organizationId/contacts")
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  @Get()
  list(
    @Param("organizationId") organizationId: string,
    @Query() query: ListContactsQueryDto
  ) {
    return this.contacts.list(organizationId, query);
  }

  @Post()
  create(
    @Param("organizationId") organizationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateContactDto
  ) {
    return this.contacts.create(organizationId, user.id, dto);
  }

  @Get(":contactId")
  getOne(
    @Param("organizationId") organizationId: string,
    @Param("contactId") contactId: string
  ) {
    return this.contacts.getOne(organizationId, contactId);
  }

  @Patch(":contactId")
  update(
    @Param("organizationId") organizationId: string,
    @Param("contactId") contactId: string,
    @Body() dto: UpdateContactDto
  ) {
    return this.contacts.update(organizationId, contactId, dto);
  }

  @Delete(":contactId")
  remove(
    @Param("organizationId") organizationId: string,
    @Param("contactId") contactId: string
  ) {
    return this.contacts.remove(organizationId, contactId);
  }
}