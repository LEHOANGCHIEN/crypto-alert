import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { BrevoEmailProvider } from './brevo.provider';
import { EMAIL_PROVIDER, type EmailProvider } from './email-provider.interface';
import { EmailTokenService } from './email-token.service';
import { EmailService } from './email.service';
import { MockEmailProvider } from './mock.provider';
import { OffEmailProvider } from './off.provider';

@Module({
  providers: [
    EmailService,
    EmailTokenService,
    {
      provide: EMAIL_PROVIDER,
      inject: [ConfigService],
      useFactory: (c: ConfigService<Env, true>): EmailProvider => {
        const kind = c.get('EMAIL_PROVIDER', { infer: true });
        if (kind === 'mock') return new MockEmailProvider();
        if (kind === 'brevo') {
          const key = c.get('BREVO_API_KEY', { infer: true });
          const from = c.get('EMAIL_FROM', { infer: true });
          const url = c.get('APP_PUBLIC_URL', { infer: true });
          if (key === '' || from === '' || url === '') {
            new Logger('Email').warn('Account email is off: BREVO_API_KEY, EMAIL_FROM and APP_PUBLIC_URL must all be set');
            return new OffEmailProvider();
          }
          return new BrevoEmailProvider(key, from, c.get('EMAIL_FROM_NAME', { infer: true }));
        }
        return new OffEmailProvider();
      },
    },
  ],
  exports: [EmailService, EmailTokenService, EMAIL_PROVIDER],
})
export class EmailModule {}
