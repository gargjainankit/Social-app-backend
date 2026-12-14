import bcrypt from "bcryptjs";
import { PrismaClient, OrgRole } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash("Password123!", 12);

  const superAdmin = await prisma.user.upsert({
    where: { email: "admin@centralhub.ai" },
    update: {},
    create: {
      email: "admin@centralhub.ai",
      fullName: "Platform Super Admin",
      passwordHash,
      globalRole: "SUPER_ADMIN",
      emailVerifiedAt: new Date(),
    },
  });

  const owner = await prisma.user.upsert({
    where: { email: "owner@demo.clinic" },
    update: {},
    create: {
      email: "owner@demo.clinic",
      fullName: "Riya Sharma",
      phone: "+919876543210",
      passwordHash,
      emailVerifiedAt: new Date(),
    },
  });

  const agent = await prisma.user.upsert({
    where: { email: "agent@demo.clinic" },
    update: {},
    create: {
      email: "agent@demo.clinic",
      fullName: "Aman Verma",
      phone: "+919876543211",
      passwordHash,
      emailVerifiedAt: new Date(),
    },
  });

  let org = await prisma.organization.findUnique({
    where: { slug: "smilecare-dental" },
  });

  if (!org) {
    org = await prisma.organization.create({
      data: {
        name: "SmileCare Dental",
        slug: "smilecare-dental",
        industry: "Healthcare",
        category: "Dental Clinic",
        country: "IN",
      },
    });

    await prisma.organizationMember.createMany({
      data: [
        { organizationId: org.id, userId: owner.id, role: OrgRole.OWNER },
        { organizationId: org.id, userId: agent.id, role: OrgRole.AGENT },
      ],
    });

    await prisma.integration.createMany({
      data: [
        { organizationId: org.id, provider: "WHATSAPP" },
        { organizationId: org.id, provider: "META" },
        { organizationId: org.id, provider: "GOOGLE" },
      ],
    });

    await prisma.subscription.create({
      data: {
        organizationId: org.id,
        planCode: "trial",
        status: "trialing",
        seats: 5,
        limits: { messages: 1000, aiRuns: 100 },
      },
    });

    const contacts = await Promise.all([
      prisma.contact.create({
        data: {
          organizationId: org.id,
          name: "Priya Mehta",
          email: "priya@example.com",
          phone: "+919811122233",
          source: "whatsapp",
          tags: ["hot", "consultation"],
          assignedToId: agent.id,
          createdById: owner.id,
          consentWhatsapp: true,
          lastInteractionAt: new Date(),
        },
      }),
      prisma.contact.create({
        data: {
          organizationId: org.id,
          name: "Rahul Kapoor",
          email: "rahul@example.com",
          phone: "+919822233344",
          source: "instagram",
          tags: ["whitening"],
          assignedToId: agent.id,
          createdById: owner.id,
          lastInteractionAt: new Date(),
        },
      }),
    ]);

    const [priya, rahul] = contacts;

    const convPriya = await prisma.conversation.create({
      data: {
        organizationId: org.id,
        contactId: priya.id,
        channel: "whatsapp",
        status: "OPEN",
        unreadCount: 2,
        lastMessageAt: new Date(),
        tags: ["consultation"],
        assignedToId: agent.id,
      },
    });

    const convRahul = await prisma.conversation.create({
      data: {
        organizationId: org.id,
        contactId: rahul.id,
        channel: "instagram",
        status: "PENDING",
        unreadCount: 0,
        lastMessageAt: new Date(Date.now() - 3600_000),
        assignedToId: agent.id,
      },
    });

    const now = Date.now();
    await prisma.message.createMany({
      data: [
        {
          organizationId: org.id,
          conversationId: convPriya.id,
          direction: "INBOUND",
          body: "Hi, I need a dental cleaning appointment this week.",
          status: "received",
          createdAt: new Date(now - 7200_000),
        },
        {
          organizationId: org.id,
          conversationId: convPriya.id,
          direction: "OUTBOUND",
          body: "Hello Priya! We have slots on Thursday. Would morning work?",
          status: "sent",
          sentByUserId: agent.id,
          createdAt: new Date(now - 3600_000),
        },
        {
          organizationId: org.id,
          conversationId: convPriya.id,
          direction: "INBOUND",
          body: "Thursday morning is perfect.",
          status: "received",
          createdAt: new Date(now - 1800_000),
        },
        {
          organizationId: org.id,
          conversationId: convRahul.id,
          direction: "INBOUND",
          body: "What is the price for teeth whitening?",
          status: "received",
          createdAt: new Date(now - 86400_000),
        },
      ],
    });

    const leadPriya = await prisma.lead.create({
      data: {
        organizationId: org.id,
        contactId: priya.id,
        title: "Cleaning appointment — Priya",
        source: "whatsapp",
        status: "APPOINTMENT_SCHEDULED",
        score: 72,
        assignedToId: agent.id,
        createdById: owner.id,
        notes: "Requested cleaning this week",
      },
    });

    await prisma.lead.create({
      data: {
        organizationId: org.id,
        contactId: rahul.id,
        title: "Whitening inquiry — Rahul",
        source: "instagram",
        status: "NEW",
        score: 45,
        assignedToId: agent.id,
        createdById: owner.id,
      },
    });

    await prisma.leadActivity.createMany({
      data: [
        {
          leadId: leadPriya.id,
          type: "message",
          content: "Confirmed Thursday morning slot",
          createdBy: agent.id,
        },
        {
          leadId: leadPriya.id,
          type: "status",
          content: "Moved to APPOINTMENT_SCHEDULED",
          createdBy: owner.id,
        },
      ],
    });
  }

  const conversationCount = await prisma.conversation.count({
    where: { organizationId: org.id },
  });

  if (conversationCount === 0) {
    let priya = await prisma.contact.findFirst({
      where: { organizationId: org.id, phone: "+919811122233" },
    });
    let rahul = await prisma.contact.findFirst({
      where: { organizationId: org.id, phone: "+919822233344" },
    });

    if (!priya) {
      priya = await prisma.contact.create({
        data: {
          organizationId: org.id,
          name: "Priya Mehta",
          email: "priya@example.com",
          phone: "+919811122233",
          source: "whatsapp",
          tags: ["hot", "consultation"],
          assignedToId: agent.id,
          createdById: owner.id,
          consentWhatsapp: true,
          lastInteractionAt: new Date(),
        },
      });
    }

    if (!rahul) {
      rahul = await prisma.contact.create({
        data: {
          organizationId: org.id,
          name: "Rahul Kapoor",
          email: "rahul@example.com",
          phone: "+919822233344",
          source: "instagram",
          tags: ["whitening"],
          assignedToId: agent.id,
          createdById: owner.id,
          lastInteractionAt: new Date(),
        },
      });
    }

    const convPriya = await prisma.conversation.create({
      data: {
        organizationId: org.id,
        contactId: priya.id,
        channel: "whatsapp",
        status: "OPEN",
        unreadCount: 2,
        lastMessageAt: new Date(),
        tags: ["consultation"],
        assignedToId: agent.id,
      },
    });

    const convRahul = await prisma.conversation.create({
      data: {
        organizationId: org.id,
        contactId: rahul.id,
        channel: "instagram",
        status: "PENDING",
        unreadCount: 0,
        lastMessageAt: new Date(Date.now() - 3600_000),
        assignedToId: agent.id,
      },
    });

    const now = Date.now();
    await prisma.message.createMany({
      data: [
        {
          organizationId: org.id,
          conversationId: convPriya.id,
          direction: "INBOUND",
          body: "Hi, I need a dental cleaning appointment this week.",
          status: "received",
          createdAt: new Date(now - 7200_000),
        },
        {
          organizationId: org.id,
          conversationId: convPriya.id,
          direction: "OUTBOUND",
          body: "Hello Priya! We have slots on Thursday. Would morning work?",
          status: "sent",
          sentByUserId: agent.id,
          createdAt: new Date(now - 3600_000),
        },
        {
          organizationId: org.id,
          conversationId: convPriya.id,
          direction: "INBOUND",
          body: "Thursday morning is perfect.",
          status: "received",
          createdAt: new Date(now - 1800_000),
        },
        {
          organizationId: org.id,
          conversationId: convRahul.id,
          direction: "INBOUND",
          body: "What is the price for teeth whitening?",
          status: "received",
          createdAt: new Date(now - 86400_000),
        },
      ],
    });

    const leadCount = await prisma.lead.count({
      where: { organizationId: org.id },
    });
    if (leadCount === 0) {
      const leadPriya = await prisma.lead.create({
        data: {
          organizationId: org.id,
          contactId: priya.id,
          title: "Cleaning appointment — Priya",
          source: "whatsapp",
          status: "APPOINTMENT_SCHEDULED",
          score: 72,
          assignedToId: agent.id,
          createdById: owner.id,
          notes: "Requested cleaning this week",
        },
      });

      await prisma.lead.create({
        data: {
          organizationId: org.id,
          contactId: rahul.id,
          title: "Whitening inquiry — Rahul",
          source: "instagram",
          status: "NEW",
          score: 45,
          assignedToId: agent.id,
          createdById: owner.id,
        },
      });

      await prisma.leadActivity.createMany({
        data: [
          {
            leadId: leadPriya.id,
            type: "message",
            content: "Confirmed Thursday morning slot",
            createdBy: agent.id,
          },
        ],
      });
    }
  }

  console.log("Seed complete", {
    superAdmin: superAdmin.email,
    owner: owner.email,
    agent: agent.email,
    password: "Password123!",
    organization: org.slug,
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
