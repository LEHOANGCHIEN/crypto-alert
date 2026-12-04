import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CommunityNotifier } from './community-notifier.service';
import { ModerationService } from './moderation.service';

/**
 * AI moderation, for the job `ai-moderate`. A module of its own without routes: if the jobs loaded CommunityModule, its
 * `/users/:username` would be registered before `/users/me` of UsersModule and answer instead of it.
 */
@Module({ imports: [AiModule, NotificationsModule], providers: [CommunityNotifier, ModerationService], exports: [CommunityNotifier, ModerationService] })
export class ModerationModule {}
