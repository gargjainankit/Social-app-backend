import {
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHmac, timingSafeEqual } from "crypto";
import { PrismaService } from "../prisma/prisma.service";

export type MetaPayload = {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string; display_phone_number?: string };
        messages?: Array<{ id?: string; from?: string; text?: { body?: string } }>;
      };
    }>;
  }>;
};

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService
  ) {}

  verifyMetaSubscription(
    mode: string | undefined,
    token: string | undefined,
    challenge: string | undefined
  ) {
    const expected =
      this.config.get<string>("META_WEBHOOK_VERIFY_TOKEN") ??
      "centralhub-dev-verify";

    if (mode === "subscribe" && token === expected && challenge) {
      return challenge;
    }

    throw new UnauthorizedException("Webhook verification failed");
  }

  verifyMetaSignature(rawBody: string, signatureHeader: string | undefined) {
    const secret = this.config.get<string>("META_APP_SECRET");
    if (!secret) {
      this.logger.warn(
        "META_APP_SECRET not set; accepting Meta webhook without signature validation"
      );
      return { valid: true, warning: "signature_skipped" as const };
    }

    if (!signatureHeader?.startsWith("sha256=")) {
      return { valid: false, warning: "missing_signature" as const };
    }

    const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
    const provided = signatureHeader.slice("sha256=".length);

    try {
      const valid = timingSafeEqual(
        Buffer.from(expected, "hex"),
        Buffer.from(provided, "hex")
      );
      return { valid, warning: valid ? undefined : ("invalid_signature" as const) };
    } catch {
      return { valid: false, warning: "invalid_signature" as const };
    }
  }

  extractEventId(payload: MetaPayload): string | null {
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        for (const msg of change.value?.messages ?? []) {
          if (msg.id) return msg.id;
        }
      }
      if (entry.id) return `entry:${entry.id}`;
    }
    return null;
  }

  async resolveOrganizationId(payload: MetaPayload): Promise<string | null> {
    const phoneIds = new Set<string>();
    const pageIds = new Set<string>();

    for (const entry of payload.entry ?? []) {
      if (entry.id) pageIds.add(entry.id);
      for (const change of entry.changes ?? []) {
        const pnid = change.value?.metadata?.phone_number_id;
        if (pnid) phoneIds.add(pnid);
      }
    }

    if (phoneIds.size === 0 && pageIds.size === 0) return null;

    const accounts = await this.prisma.connectedAccount.findMany({
      where: { isActive: true },
      select: { organizationId: true, metadata: true, externalId: true },
    });

    for (const acc of accounts) {
      const meta = acc.metadata as Record<string, string> | null;
      if (meta?.phone_number_id && phoneIds.has(meta.phone_number_id)) {
        return acc.organizationId;
      }
      if (meta?.page_id && pageIds.has(meta.page_id)) {
        return acc.organizationId;
      }
      if (pageIds.has(acc.externalId)) {
        return acc.organizationId;
      }
    }

    return null;
  }

  async ingestMetaWebhook(payload: MetaPayload, rawBody: string, signature?: string) {
    const sig = this.verifyMetaSignature(rawBody, signature);
    if (!sig.valid) {
      throw new UnauthorizedException("Invalid webhook signature");
    }

    const eventId = this.extractEventId(payload);
    if (!eventId) {
      this.logger.warn("Meta webhook without extractable event id");
      return { received: true, duplicate: false, unassigned: true };
    }

    const existing = await this.prisma.webhookEvent.findUnique({
      where: { provider_eventId: { provider: "meta", eventId } },
    });

    if (existing) {
      return { received: true, duplicate: true };
    }

    const organizationId = await this.resolveOrganizationId(payload);

    await this.prisma.webhookEvent.create({
      data: {
        provider: "meta",
        eventId,
        organizationId,
        payload: payload as object,
        processedAt: organizationId ? new Date() : null,
      },
    });

    return {
      received: true,
      duplicate: false,
      unassigned: !organizationId,
      ...(sig.warning ? { signatureWarning: sig.warning } : {}),
    };
  }

  async ingestFixture(
    organizationId: string,
    body: {
      from?: string;
      text?: string;
      externalMessageId?: string;
    }
  ) {
    const from = body.from ?? "+919999999999";
    const text = body.text ?? "Hello from dev webhook fixture";
    const messageId = body.externalMessageId ?? `fixture-${Date.now()}`;

    let contact = await this.prisma.contact.findFirst({
      where: { organizationId, phone: from, deletedAt: null },
    });

    if (!contact) {
      contact = await this.prisma.contact.create({
        data: {
          organizationId,
          name: "Webhook Test Contact",
          phone: from,
          source: "whatsapp-fixture",
          consentWhatsapp: true,
        },
      });
    }

    let conversation = await this.prisma.conversation.findFirst({
      where: {
        organizationId,
        contactId: contact.id,
        channel: "whatsapp",
        deletedAt: null,
      },
    });

    if (!conversation) {
      conversation = await this.prisma.conversation.create({
        data: {
          organizationId,
          contactId: contact.id,
          channel: "whatsapp",
          status: "OPEN",
          unreadCount: 1,
          lastMessageAt: new Date(),
        },
      });
    } else {
      conversation = await this.prisma.conversation.update({
        where: { id: conversation.id },
        data: {
          unreadCount: { increment: 1 },
          lastMessageAt: new Date(),
        },
      });
    }

    const message = await this.prisma.message.create({
      data: {
        organizationId,
        conversationId: conversation.id,
        direction: "INBOUND",
        body: text,
        status: "received",
        externalId: messageId,
        webhookEventId: messageId,
        metadata: { fixture: true },
      },
    });

    await this.prisma.webhookEvent.upsert({
      where: {
        provider_eventId: { provider: "meta", eventId: messageId },
      },
      create: {
        provider: "meta",
        eventId: messageId,
        organizationId,
        payload: { fixture: true, text },
        processedAt: new Date(),
      },
      update: { processedAt: new Date() },
    });

    return {
      contactId: contact.id,
      conversationId: conversation.id,
      messageId: message.id,
    };
  }

  assertDevWebhookKey(header: string | undefined) {
    const expected =
      this.config.get<string>("DEV_WEBHOOK_KEY") ?? "dev-webhook-key";
    if (header !== expected) {
      throw new ForbiddenException("Invalid dev webhook key");
    }
  }
}