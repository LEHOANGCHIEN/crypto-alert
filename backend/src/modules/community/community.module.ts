import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MarketModule } from '../market/market.module';
import { AdminService } from './admin.service';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';
import { CommunityLimits } from './community-limits';
import { IdeasController } from './ideas.controller';
import { IdeasService } from './ideas.service';
import { MindsController } from './minds.controller';
import { MindsService } from './minds.service';
import { AdminController, ReportsController } from './moderation.controller';
import { ModerationModule } from './moderation.module';
import { ProfilesController } from './profiles.controller';
import { ProfilesService } from './profiles.service';
import { ReactionsController } from './reactions.controller';
import { ReactionsService } from './reactions.service';
import { ReportsService } from './reports.service';
import { SearchController } from './search.controller';

/** Ideas, minds, comments, likes, follows, votes, reports (Phase 7e, API.md §3.15). */
@Module({
  imports: [AuthModule, MarketModule, ModerationModule],
  controllers: [ProfilesController, IdeasController, MindsController, CommentsController, ReactionsController, SearchController, ReportsController, AdminController],
  providers: [ProfilesService, IdeasService, MindsService, CommentsService, ReactionsService, CommunityLimits, ReportsService, AdminService],
})
export class CommunityModule {}
