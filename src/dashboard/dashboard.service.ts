import { Injectable } from "@nestjs/common";
import { LeadStatus } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

const AI_RECOMMENDATIONS = [
  {
    id: "phase6-ai-1",
    title: "Reply to open conversations",
    summary:
      "Several conversations may need follow-up. Full AI prioritization ships in Phase 6.",
    priority: "medium",
  },
  {
    id: "phase6-ai-2",
    title: "Connect WhatsApp for unified inbox",
    summary:
      "Link WhatsApp in Integrations to route inbound messages into CentralHub.",
    priority: "high",
  },
];

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getMetrics(organizationId: string) {
    const startOfToday = new Date();
    startOfToday.setUTCHours(0, 0, 0, 0);

    const [
      totalLeads,
      newLeadsToday,
      totalContacts,
      totalConversations,
      unreadAgg,
      totalReviews,
      ratingAgg,
      adSpendAgg,
      convertedLeads,
      pendingFollowUps,
      connectedPlatforms,
      recentActivities,
    ] = await Promise.all([
      this.prisma.lead.count({
        where: { organizationId, deletedAt: null },
      }),
      this.prisma.lead.count({
        where: {
          organizationId,
          deletedAt: null,
          createdAt: { gte: startOfToday },
        },
      }),
      this.prisma.contact.count({
        where: { organizationId, deletedAt: null },
      }),
      this.prisma.conversation.count({
        where: { organizationId, deletedAt: null },
      }),
      this.prisma.conversation.aggregate({
        where: { organizationId, deletedAt: null },
        _sum: { unreadCount: true },
      }),
      this.prisma.review.count({ where: { organizationId } }),
      this.prisma.review.aggregate({
        where: { organizationId },
        _avg: { rating: true },
      }),
      this.prisma.campaignMetric.aggregate({
        where: { campaign: { organizationId } },
        _sum: { spend: true },
      }),
      this.prisma.lead.count({
        where: {
          organizationId,
          deletedAt: null,
          status: LeadStatus.CONVERTED,
        },
      }),
      this.prisma.lead.count({
        where: {
          organizationId,
          deletedAt: null,
          status: { in: [LeadStatus.NEW, LeadStatus.CONTACTED] },
        },
      }),
      this.prisma.integration.count({
        where: { organizationId, status: "CONNECTED" },
      }),
      this.prisma.auditLog.findMany({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
        take: 10,
        include: {
          user: { select: { id: true, fullName: true, email: true } },
        },
      }),
    ]);

    const unreadMessages = unreadAgg._sum.unreadCount ?? 0;
    const averageRating =
      ratingAgg._avg.rating != null
        ? Math.round(ratingAgg._avg.rating * 10) / 10
        : 0;
    const totalAdSpend = adSpendAgg._sum.spend
      ? Number(adSpendAgg._sum.spend)
      : 0;
    const conversionRate =
      totalLeads > 0
        ? Math.round((convertedLeads / totalLeads) * 1000) / 10
        : 0;

    const businessHealthScore = this.computeHealthScore({
      totalLeads,
      conversionRate,
      unreadMessages,
      totalConversations,
      averageRating,
      connectedPlatforms,
    });

    return {
      totalLeads,
      newLeadsToday,
      totalContacts,
      totalConversations,
      unreadMessages,
      totalReviews,
      averageRating,
      totalAdSpend,
      conversionRate,
      pendingFollowUps,
      businessHealthScore,
      connectedPlatforms,
      recentActivities: recentActivities.map((log) => ({
        id: log.id,
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        metadata: log.metadata,
        createdAt: log.createdAt,
        user: log.user,
      })),
      aiRecommendations: AI_RECOMMENDATIONS,
    };
  }

  private computeHealthScore(input: {
    totalLeads: number;
    conversionRate: number;
    unreadMessages: number;
    totalConversations: number;
    averageRating: number;
    connectedPlatforms: number;
  }) {
    const integrationScore = Math.min(25, input.connectedPlatforms * 8);
    const pipelineScore = Math.min(
      25,
      input.conversionRate * 0.5 + Math.min(input.totalLeads, 50) * 0.3
    );
    const inboxLoad =
      input.totalConversations > 0
        ? input.unreadMessages / input.totalConversations
        : 0;
    const inboxScore = Math.max(0, 25 - Math.min(25, inboxLoad * 12));
    const reviewScore = Math.min(25, (input.averageRating / 5) * 25);

    return Math.round(
      integrationScore + pipelineScore + inboxScore + reviewScore
    );
  }
}