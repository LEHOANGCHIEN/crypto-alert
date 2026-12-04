import { Module } from '@nestjs/common';
import { CommunitySamplesService } from './community-samples.service';

/** `COMMUNITY_SAMPLES` = off | load | remove (reviews/community-samples.decision.md). Started by `main.ts` after `listen`. */
@Module({ providers: [CommunitySamplesService], exports: [CommunitySamplesService] })
export class CommunitySamplesModule {}
