import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AppError } from '../../common/app-error';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { toUserMe, userPublicSelect } from '../users/user-select';
import { freeUsername, isUniqueViolation, isUsernameTaken, USERNAME_ATTEMPTS } from '../users/username';
import type { ChangePasswordDto, LoginDto, RegisterDto, SetPasswordDto } from './dto/auth.dto';
import { EmailAccountService } from './email-account.service';
import { PasswordService } from './password.service';
import { RefreshTokenService } from './refresh-token.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
    private readonly emailAccount: EmailAccountService,
  ) {}

  private async accessToken(userId: number, role: string) {
    const expiresIn = this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
    return { accessToken: await this.jwt.signAsync({ sub: userId, role }, { expiresIn }), expiresIn };
  }

  async register(dto: RegisterDto) {
    if (await this.prisma.user.findUnique({ where: { email: dto.email }, select: { id: true } })) throw new AppError('EMAIL_TAKEN');
    const passwordHash = await this.passwords.hash(dto.password);
    const user = await this.createUser(dto, passwordHash);
    await this.emailAccount.sendVerificationOnRegister({ id: user.id, email: user.email, displayName: user.displayName }, dto.locale ?? 'vi');
    const refresh = await this.refreshTokens.issue(user.id);
    return { result: { ...(await this.accessToken(user.id, user.role)), user: toUserMe(user, true) }, refreshToken: refresh.raw };
  }

  private async createUser(dto: RegisterDto, passwordHash: string) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.user.create({
          data: {
            email: dto.email,
            passwordHash,
            username: await freeUsername(this.prisma, dto.displayName),
            displayName: dto.displayName,
            settings: { create: { locale: dto.locale, theme: dto.theme, timezone: dto.timezone } },
          },
          select: userPublicSelect,
        });
      } catch (e) {
        if (isUsernameTaken(e) && attempt < USERNAME_ATTEMPTS) continue;
        if (isUniqueViolation(e) && !isUsernameTaken(e)) throw new AppError('EMAIL_TAKEN');
        throw e;
      }
    }
  }

  async login(dto: LoginDto) {
    const found = await this.prisma.user.findUnique({ where: { email: dto.email }, select: { ...userPublicSelect, passwordHash: true } });
    if (!found) {
      await this.passwords.verifyDummy(dto.password);
      throw new AppError('INVALID_CREDENTIALS');
    }
    const { passwordHash, ...user } = found;
    if (passwordHash === null) {
      // Google-only account: same single Argon2 verification (dummy hash) and the same error as a wrong password / unknown email.
      await this.passwords.verifyDummy(dto.password);
      throw new AppError('INVALID_CREDENTIALS');
    }
    if (!(await this.passwords.verify(passwordHash, dto.password))) throw new AppError('INVALID_CREDENTIALS');
    const refresh = await this.refreshTokens.issue(user.id);
    return { result: { ...(await this.accessToken(user.id, user.role)), user: toUserMe(user, true) }, refreshToken: refresh.raw };
  }

  /** A session for a user already proven by other means (the demo button): the same tokens and cookie as a login. */
  async startSession(userId: number) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { ...userPublicSelect, passwordHash: true } });
    const { passwordHash, ...rest } = user;
    const refresh = await this.refreshTokens.issue(rest.id);
    return { result: { ...(await this.accessToken(rest.id, rest.role)), user: toUserMe(rest, passwordHash !== null) }, refreshToken: refresh.raw };
  }

  async refresh(rawToken: string | undefined) {
    const { userId, raw } = await this.refreshTokens.rotate(rawToken);
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
    if (!user) throw new AppError('REFRESH_TOKEN_INVALID');
    return { result: await this.accessToken(user.id, user.role), refreshToken: raw };
  }

  logout(rawToken: string | undefined) {
    return this.refreshTokens.revoke(rawToken);
  }

  async changePassword(userId: number, rawToken: string | undefined, dto: ChangePasswordDto): Promise<null> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
    if (!user) throw new AppError('UNAUTHENTICATED');
    if (user.passwordHash === null) throw new AppError('PASSWORD_NOT_SET');
    if (!(await this.passwords.verify(user.passwordHash, dto.currentPassword))) throw new AppError('WRONG_CURRENT_PASSWORD');
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await this.passwords.hash(dto.newPassword) } });
    await this.refreshTokens.revokeOthers(userId, rawToken);
    return null;
  }

  /** Google-only account → account with a password. Atomic: only a row whose hash is still NULL is updated, so two requests cannot both win. */
  async setPassword(userId: number, rawToken: string | undefined, dto: SetPasswordDto): Promise<null> {
    const passwordHash = await this.passwords.hash(dto.newPassword);
    const { count } = await this.prisma.user.updateMany({ where: { id: userId, passwordHash: null }, data: { passwordHash } });
    if (count === 0) {
      const exists = (await this.prisma.user.count({ where: { id: userId } })) > 0;
      throw new AppError(exists ? 'PASSWORD_ALREADY_SET' : 'UNAUTHENTICATED');
    }
    await this.refreshTokens.revokeOthers(userId, rawToken);
    return null;
  }
}
