import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcryptjs";
import { createHash, randomBytes } from "crypto";
import { PrismaService } from "../prisma/prisma.service";
import { uniqueSlug } from "../common/utils/slug";
import {
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from "./dto/auth.dto";

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService
  ) {}

  private hashToken(token: string) {
    return createHash("sha256").update(token).digest("hex");
  }

  private async issueTokens(user: {
    id: string;
    email: string;
    fullName: string;
    globalRole: "SUPER_ADMIN" | "USER";
  }) {
    const payload = {
      sub: user.id,
      email: user.email,
      fullName: user.fullName,
      globalRole: user.globalRole,
    };

    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.config.get("JWT_ACCESS_SECRET"),
      expiresIn: this.config.get("JWT_ACCESS_EXPIRES_IN", "15m"),
    });

    const refreshToken = randomBytes(48).toString("hex");
    const days = 7;
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashToken(refreshToken),
        expiresAt,
      },
    });

    return { accessToken, refreshToken, expiresAt };
  }

  private async organizationsForUser(userId: string) {
    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId, status: "ACTIVE" },
      include: { organization: true },
      orderBy: { createdAt: "asc" },
    });

    return memberships.map((m) => ({
      id: m.organization.id,
      name: m.organization.name,
      slug: m.organization.slug,
      industry: m.organization.industry,
      role: m.role,
    }));
  }

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException("Email already registered");
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const slug = uniqueSlug(dto.organizationName);
    const verifyToken = randomBytes(24).toString("hex");

    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName: dto.fullName,
          phone: dto.phone,
        },
      });

      const organization = await tx.organization.create({
        data: {
          name: dto.organizationName,
          slug,
          industry: dto.industry,
          settings: {
            emailVerificationToken: verifyToken,
            emailVerificationStub: true,
          },
        },
      });

      await tx.organizationMember.create({
        data: {
          organizationId: organization.id,
          userId: user.id,
          role: "OWNER",
        },
      });

      await tx.integration.createMany({
        data: [
          { organizationId: organization.id, provider: "WHATSAPP" },
          { organizationId: organization.id, provider: "META" },
          { organizationId: organization.id, provider: "GOOGLE" },
        ],
      });

      await tx.subscription.create({
        data: {
          organizationId: organization.id,
          planCode: "trial",
          status: "trialing",
          seats: 5,
          limits: { messages: 1000, aiRuns: 100 },
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId: organization.id,
          userId: user.id,
          action: "auth.register",
          entityType: "organization",
          entityId: organization.id,
        },
      });

      return { user, organization };
    });

    const tokens = await this.issueTokens({
      id: result.user.id,
      email: result.user.email,
      fullName: result.user.fullName,
      globalRole: result.user.globalRole,
    });

    return {
      ...tokens,
      user: {
        id: result.user.id,
        email: result.user.email,
        fullName: result.user.fullName,
        globalRole: result.user.globalRole,
        emailVerifiedAt: result.user.emailVerifiedAt,
      },
      organization: {
        id: result.organization.id,
        name: result.organization.name,
        slug: result.organization.slug,
        role: "OWNER",
      },
      // Local stub — real email provider in later phase
      emailVerification: {
        stub: true,
        message: "Email provider not configured. Use this token locally.",
        token: verifyToken,
      },
    };
  }

  async login(dto: LoginDto) {
    const email = dto.email.toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive || user.deletedAt) {
      throw new UnauthorizedException("Invalid email or password");
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException("Invalid email or password");
    }

    const tokens = await this.issueTokens({
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      globalRole: user.globalRole,
    });

    await this.prisma.auditLog.create({
      data: {
        userId: user.id,
        action: "auth.login",
        entityType: "user",
        entityId: user.id,
      },
    });

    const organizations = await this.organizationsForUser(user.id);

    return {
      ...tokens,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        globalRole: user.globalRole,
        emailVerifiedAt: user.emailVerifiedAt,
      },
      organizations,
    };
  }

  async refresh(refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findFirst({
      where: {
        tokenHash,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: { user: true },
    });

    if (!stored || !stored.user.isActive) {
      throw new UnauthorizedException("Invalid refresh token");
    }

    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });

    const tokens = await this.issueTokens({
      id: stored.user.id,
      email: stored.user.email,
      fullName: stored.user.fullName,
      globalRole: stored.user.globalRole,
    });

    return tokens;
  }

  async logout(refreshToken?: string) {
    if (!refreshToken) return { success: true };
    const tokenHash = this.hashToken(refreshToken);
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { success: true };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    const organizations = await this.organizationsForUser(userId);
    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        globalRole: user.globalRole,
        emailVerifiedAt: user.emailVerifiedAt,
      },
      organizations,
    };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const email = dto.email.toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });

    // Always return success to avoid account enumeration
    if (!user) {
      return {
        stub: true,
        message: "If the account exists, a reset token was generated.",
      };
    }

    const token = randomBytes(24).toString("hex");

    await this.prisma.auditLog.create({
      data: {
        userId: user.id,
        action: "auth.forgot_password_stub",
        entityType: "user",
        entityId: user.id,
        metadata: {
          resetToken: token,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        },
      },
    });

    return {
      stub: true,
      message:
        "Email provider not configured. Use the returned token to reset password locally.",
      token,
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const recent = await this.prisma.auditLog.findMany({
      where: { action: "auth.forgot_password_stub" },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    const log = recent.find((item) => {
      const meta = item.metadata as { resetToken?: string } | null;
      return meta?.resetToken === dto.token;
    });

    if (!log?.userId) {
      throw new BadRequestException("Invalid or expired reset token");
    }

    const meta = log.metadata as { expiresAt?: string } | null;
    if (meta?.expiresAt && new Date(meta.expiresAt) < new Date()) {
      throw new BadRequestException("Reset token expired");
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 12);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: log.userId },
        data: { passwordHash },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: log.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.auditLog.create({
        data: {
          userId: log.userId,
          action: "auth.reset_password",
          entityType: "user",
          entityId: log.userId,
        },
      }),
    ]);

    return { success: true };
  }

  async verifyEmail(dto: VerifyEmailDto, userId?: string) {
    // Prefer matching org settings token created at register
    const orgs = await this.prisma.organization.findMany({
      where: userId
        ? { members: { some: { userId, role: "OWNER" } } }
        : undefined,
    });

    const matched = orgs.find((org) => {
      const settings = org.settings as { emailVerificationToken?: string } | null;
      return settings?.emailVerificationToken === dto.token;
    });

    if (!matched) {
      throw new BadRequestException("Invalid verification token");
    }

    const ownerMembership = await this.prisma.organizationMember.findFirst({
      where: { organizationId: matched.id, role: "OWNER" },
    });

    if (!ownerMembership) {
      throw new BadRequestException("Owner not found");
    }

    await this.prisma.user.update({
      where: { id: ownerMembership.userId },
      data: { emailVerifiedAt: new Date() },
    });

    return { success: true, verifiedUserId: ownerMembership.userId };
  }
}
