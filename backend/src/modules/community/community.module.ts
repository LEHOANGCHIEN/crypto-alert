import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MarketModule } from '../market/market.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';
import { CommunityLimits } from './community-limits';
import { CommunityNotifier } from './community-notifier.service';
import { IdeasController } from './ideas.controller';
import { IdeasService } from './ideas.service';
import { MindsController } from './minds.controller';
import { MindsService } from './minds.service';
import { ProfilesController } from './profiles.controller';
import { ProfilesService } from './profiles.service';
import { ReactionsController } from './reactions.controller';
import { ReactionsService } from './reactions.service';
import { SearchController } from './search.controller';

/** Ideas, minds, comments, likes, follows, votes, reports (Phase 7e, API.md §3.15). */
@Module({
  imports: [AuthModule, MarketModule, NotificationsModule],
  controllers: [ProfilesController, IdeasController, MindsController, CommentsController, ReactionsController, SearchController],
  providers: [ProfilesService, IdeasService, MindsService, CommentsService, ReactionsService, CommunityLimits, CommunityNotifier],
})
export class CommunityModule {}
