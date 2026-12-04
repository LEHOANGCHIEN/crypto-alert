import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ProfilesController } from './profiles.controller';
import { ProfilesService } from './profiles.service';

/** Ideas, minds, comments, likes, follows, votes, reports (Phase 7e, API.md §3.15). */
@Module({ imports: [AuthModule], controllers: [ProfilesController], providers: [ProfilesService] })
export class CommunityModule {}
