import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { PrismaModule } from "./prisma/prisma.module";
import { HealthModule } from "./health/health.module";
import { DesignSystemModule } from "./design-system/design-system.module";
import { AuthModule } from "./auth/auth.module";
import { OrganizationsModule } from "./organizations/organizations.module";
import { DashboardModule } from "./dashboard/dashboard.module";
import { IntegrationsModule } from "./integrations/integrations.module";
import { WebhooksModule } from "./webhooks/webhooks.module";
import { ContactsModule } from "./contacts/contacts.module";
import { LeadsModule } from "./leads/leads.module";
import { InboxModule } from "./inbox/inbox.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [".env"],
    }),
    PrismaModule,
    HealthModule,
    DesignSystemModule,
    AuthModule,
    OrganizationsModule,
    DashboardModule,
    IntegrationsModule,
    WebhooksModule,
    ContactsModule,
    LeadsModule,
    InboxModule,
  ],
})
export class AppModule {}
