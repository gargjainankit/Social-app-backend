import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { WebhooksService, type MetaPayload } from "./webhooks.service";

@ApiTags("webhooks")
@Controller("webhooks")
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Get("meta")
  verifyMeta(
    @Query("hub.mode") mode: string,
    @Query("hub.verify_token") token: string,
    @Query("hub.challenge") challenge: string,
    @Res() res: Response
  ) {
    const result = this.webhooks.verifyMetaSubscription(mode, token, challenge);
    return res.status(200).type("text/plain").send(result);
  }

  @Post("meta")
  async receiveMeta(
    @Req() req: Request,
    @Headers("x-hub-signature-256") signature: string | undefined,
    @Body() body: Record<string, unknown>
  ) {
    const rawBody =
      (req as Request & { rawBody?: Buffer }).rawBody?.toString("utf8") ??
      JSON.stringify(body);
    return this.webhooks.ingestMetaWebhook(body as MetaPayload, rawBody, signature);
  }

  @Post("meta/fixture")
  async metaFixture(
    @Headers("x-dev-webhook-key") devKey: string | undefined,
    @Body()
    body: {
      organizationId?: string;
      from?: string;
      text?: string;
      externalMessageId?: string;
    }
  ) {
    this.webhooks.assertDevWebhookKey(devKey);
    if (!body.organizationId) {
      throw new BadRequestException("organizationId required");
    }
    return this.webhooks.ingestFixture(body.organizationId, body);
  }
}