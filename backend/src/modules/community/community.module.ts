import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MarketModule } from '../market/market.module';
import { CommunityLimits } from './community-limits';
import { IdeasController } from './ideas.controller';
import { IdeasService } from './ideas.service';
import { ProfilesController } from './profiles.controller';
import { ProfilesService } from './profiles.service';

/** Ideas, minds, comments, likes, follows, votes, reports (Phase 7e, API.md §3.15). */
@Module({
  imports: [AuthModule, MarketModule],
  controllers: [ProfilesController, IdeasController],
  providers: [ProfilesService, IdeasService, CommunityLimits],
})
export class CommunityModule {}
