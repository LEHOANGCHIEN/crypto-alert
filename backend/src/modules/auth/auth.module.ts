import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import type { Env } from '../../config/env';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { EmailModule } from '../email/email.module';
import { RateLimitModule, ResettableThrottlerStorage } from '../rate-limit/rate-limit.module';
import { AuthController } from './auth.controller';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';
import { AuthService } from './auth.service';
import { EmailAccountService } from './email-account.service';
import { EmailAuthController } from './email-auth.controller';
import { EmailRateLimitGuard } from './email-rate-limit.guard';
import { GoogleAccountService } from './google-account.service';
import { GoogleAuthController } from './google-auth.controller';
import { GoogleIdentityProvider } from './identity/google.provider';
import { IDENTITY_PROVIDER, type IdentityProvider } from './identity/identity-provider.interface';
import { MockIdentityProvider } from './identity/mock.provider';
import { OffIdentityProvider } from './identity/off.provider';
import { PasswordService } from './password.service';
import { RefreshCookieService } from './refresh-cookie.service';
import { RefreshTokenService } from './refresh-token.service';

@Module({
  imports: [
    EmailModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (c: ConfigService<Env, true>) => ({ secret: c.get('JWT_ACCESS_SECRET', { infer: true }), signOptions: { algorithm: 'HS256' }, verifyOptions: { algorithms: ['HS256'] } }),
    }),
    RateLimitModule,
    ThrottlerModule.forRootAsync({
      imports: [RateLimitModule],
      inject: [ConfigService, ResettableThrottlerStorage],
      useFactory: (c: ConfigService<Env, true>, storage: ResettableThrottlerStorage) => ({
        throttlers: [{ ttl: 60_000, limit: c.get('LOGIN_RATE_LIMIT_PER_MINUTE', { infer: true }) }],
        storage,
      }),
    }),
  ],
  controllers: [AuthController, EmailAuthController, GoogleAuthController],
  providers: [
    AuthService,
    PasswordService,
    RefreshTokenService,
    RefreshCookieService,
    GoogleAccountService,
    EmailAccountService,
    JwtAuthGuard,
    AuthRateLimitGuard,
    EmailRateLimitGuard,
    {
      provide: IDENTITY_PROVIDER,
      inject: [ConfigService],
      useFactory: (c: ConfigService<Env, true>): IdentityProvider => {
        const kind = c.get('AUTH_GOOGLE_PROVIDER', { infer: true });
        if (kind === 'mock') return new MockIdentityProvider();
        if (kind === 'google') {
          const google = new GoogleIdentityProvider(
            c.get('GOOGLE_CLIENT_ID', { infer: true }),
            c.get('GOOGLE_CLIENT_SECRET', { infer: true }),
            c.get('GOOGLE_REDIRECT_URI', { infer: true }),
          );
          if (!google.isEnabled()) {
            new Logger('GoogleSignIn').warn('Google sign-in is off: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI must all be set');
          }
          return google;
        }
        return new OffIdentityProvider();
      },
    },
  ],
  exports: [JwtModule, JwtAuthGuard, RateLimitModule, IDENTITY_PROVIDER, AuthService, RefreshCookieService, AuthRateLimitGuard],
})
export class AuthModule {}
