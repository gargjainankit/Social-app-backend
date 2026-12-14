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
  CreateConversationNoteDto,
  ListConversationsQueryDto,
  SendMessageDto,
  UpdateConversationDto,
} from "./dto/inbox.dto";
import { InboxService } from "./inbox.service";

@ApiTags("inbox")
@ApiBearerAuth()
@ApiHeader({ name: "x-organization-id", required: true })
@UseGuards(JwtAuthGuard, OrgMembershipGuard)
@Controller("organizations/:organizationId/conversations")
export class InboxController {
  constructor(private readonly inbox: InboxService) {}

  @Get()
  list(
    @Param("organizationId") organizationId: string,
    @Query() query: ListConversationsQueryDto
  ) {
    return this.inbox.listConversations(organizationId, query);
  }

  @Get(":conversationId")
  getOne(
    @Param("organizationId") organizationId: string,
    @Param("conversationId") conversationId: string
  ) {
    return this.inbox.getConversation(organizationId, conversationId);
  }

  @Post(":conversationId/messages")
  sendMessage(
    @Param("organizationId") organizationId: string,
    @Param("conversationId") conversationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: SendMessageDto
  ) {
    return this.inbox.sendMessage(
      organizationId,
      conversationId,
      user.id,
      dto
    );
  }

  @Patch(":conversationId")
  update(
    @Param("organizationId") organizationId: string,
    @Param("conversationId") conversationId: string,
    @Body() dto: UpdateConversationDto
  ) {
    return this.inbox.updateConversation(organizationId, conversationId, dto);
  }

  @Post(":conversationId/notes")
  addNote(
    @Param("organizationId") organizationId: string,
    @Param("conversationId") conversationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateConversationNoteDto
  ) {
    return this.inbox.addNote(organizationId, conversationId, user.id, dto);
  }
}