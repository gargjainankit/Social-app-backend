import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { IntegrationProvider, IntegrationStatus } from "@prisma/client";
import { randomUUID } from "crypto";
import { PrismaService } from "../prisma/prisma.service";

const PROVIDERS: IntegrationProvider[] = ["WHATSAPP", "META", "GOOGLE"];

function stubToken(label: string) {
  return `enc:stub:${label}:${randomUUID()}`;
}

@Injectable()
export class IntegrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService
  ) {}

  async list(organizationId: string) {
    await this.ensureDefaultIntegrations(organizationId);

    const integrations = await this.prisma.integration.findMany({
      where: { organizationId },
      orderBy: { provider: "asc" },
    });

    const accounts = await this.prisma.connectedAccount.findMany({
      where: { organizationId, isActive: true },
      select: {
        id: true,
        provider: true,
        externalId: true,
        name: true,
        tokenExpiresAt: true,
        scopes: true,
        metadata: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return { integrations, connectedAccounts: accounts };
  }

  async connect(organizationId: string, provider: IntegrationProvider) {
    this.assertProvider(provider);

    await this.prisma.integration.upsert({
      where: {
        organizationId_provider: { organizationId, provider },
      },
      create: {
        organizationId,
        provider,
        status: IntegrationStatus.PENDING,
      },
      update: {
        status: IntegrationStatus.PENDING,
        lastError: null,
      },
    });

    const externalId = `mock-${provider.toLowerCase()}-${organizationId.slice(0, 8)}`;
    const mockMeta: Record<string, string> = {
      WHATSAPP: { phone_number_id: `pnid_${externalId}` },
      META: { page_id: `page_${externalId}` },
      GOOGLE: { location_id: `loc_${externalId}` },
    }[provider];

    const account = await this.prisma.connectedAccount.upsert({
      where: {
        organizationId_provider_externalId: {
          organizationId,
          provider,
          externalId,
        },
      },
      create: {
        organizationId,
        provider,
        externalId,
        name: `Mock ${provider} account`,
        accessTokenEnc: stubToken("access"),
        refreshTokenEnc: stubToken("refresh"),
        tokenExpiresAt: new Date(Date.now() + 86_400_000),
        scopes: ["stub"],
        metadata: mockMeta,
        isActive: true,
      },
      update: {
        accessTokenEnc: stubToken("access"),
        refreshTokenEnc: stubToken("refresh"),
        tokenExpiresAt: new Date(Date.now() + 86_400_000),
        isActive: true,
        metadata: mockMeta,
      },
    });

    const integration = await this.prisma.integration.update({
      where: {
        organizationId_provider: { organizationId, provider },
      },
      data: {
        status: IntegrationStatus.CONNECTED,
        lastSyncAt: new Date(),
      },
    });

    return {
      integration,
      connectedAccount: {
        id: account.id,
        provider: account.provider,
        externalId: account.externalId,
        name: account.name,
        metadata: account.metadata,
      },
    };
  }

  async disconnect(organizationId: string, provider: IntegrationProvider) {
    this.assertProvider(provider);

    const existing = await this.prisma.integration.findUnique({
      where: {
        organizationId_provider: { organizationId, provider },
      },
    });

    if (!existing) {
      throw new NotFoundException("Integration not found");
    }

    const integration = await this.prisma.integration.update({
      where: {
        organizationId_provider: { organizationId, provider },
      },
      data: { status: IntegrationStatus.DISCONNECTED },
    });

    await this.prisma.connectedAccount.updateMany({
      where: { organizationId, provider },
      data: { isActive: false },
    });

    return { integration };
  }

  getOAuthUrl(organizationId: string, provider: IntegrationProvider) {
    this.assertProvider(provider);
    const state = randomUUID();
    const base =
      this.config.get<string>("FRONTEND_URL") ?? "http://localhost:3000";
    const redirect = `${base}/app/integrations?provider=${provider}&state=${state}`;
    const url = `https://oauth.stub.centralhub.local/${provider.toLowerCase()}?organizationId=${organizationId}&state=${state}&redirect_uri=${encodeURIComponent(redirect)}`;

    return {
      provider,
      state,
      url,
      note: "Stub OAuth URL for local testing (Phase 3). Real OAuth ships with provider credentials.",
    };
  }

  private assertProvider(provider: string): asserts provider is IntegrationProvider {
    if (!PROVIDERS.includes(provider as IntegrationProvider)) {
      throw new BadRequestException(
        `Invalid provider. Allowed: ${PROVIDERS.join("|")}`
      );
    }
  }

  private async ensureDefaultIntegrations(organizationId: string) {
    for (const provider of PROVIDERS) {
      await this.prisma.integration.upsert({
        where: {
          organizationId_provider: { organizationId, provider },
        },
        create: { organizationId, provider },
        update: {},
      });
    }
  }
}