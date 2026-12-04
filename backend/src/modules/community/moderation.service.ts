import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { aiFailure, AiService } from '../ai/ai.service';
import { batches } from '../ai/batches';
import { SourceError } from '../sources/source.types';
import { CommunityNotifier } from './community-notifier.service';
import { judgements, ModerationAnswer, moderationRequest, type Judgement } from './moderation.prompt';
import { changeStatus, lockTarget, updateTarget } from './targets';
import { moderatedText } from './text';
import type { TargetType } from './visibility';

const PER_RUN = 30;
const BATCH = 10;
const MAX_ATTEMPTS = 3;

export type ModerationRun = { allow: number; review: number; block: number; failed: number; requests: number; stoppedBy: string | null };
type Due = { type: TargetType; id: number; title: string | null; body: string; contentHash: string; attempts: number };

/** Not deleted, not decided by an admin for this text, and never judged or changed since. */
const DUE = Prisma.sql`status <> 'DELETED' AND mod_attempts < ${MAX_ATTEMPTS} AND reviewed_at IS NULL AND (mod_status = 'PENDING' OR mod_input_hash IS DISTINCT FROM content_hash)`;
const COLUMNS = Prisma.sql`body, content_hash AS "contentHash", mod_attempts::int AS attempts, created_at`;

/** Reads every published text once and hides clear violations (decision 7e §6, docs/AI.md §5b). Without AI everything stays as it is. */
@Injectable()
export class ModerationService {
  private readonly log = new Logger('Moderation');

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly notifier: CommunityNotifier,
  ) {}

  private due(limit: number): Promise<Due[]> {
    return this.prisma.$queryRaw<Due[]>`
      SELECT type, id, title, body, "contentHash", attempts FROM (
        SELECT 'idea' AS type, id, title, ${COLUMNS} FROM ideas WHERE ${DUE}
        UNION ALL SELECT 'mind', id, NULL, ${COLUMNS} FROM minds WHERE ${DUE}
        UNION ALL SELECT 'comment', id, NULL, ${COLUMNS} FROM comments WHERE ${DUE}
      ) waiting
      ORDER BY created_at, type, id
      LIMIT ${limit}`;
  }

  async hasWork(): Promise<boolean> {
    return this.ai.isEnabled('llm:moderate') && (await this.due(1)).length > 0;
  }

  /** Job `ai-moderate`. An outage or a used-up budget ends the run and costs no text an attempt. */
  async run(): Promise<ModerationRun> {
    const result: ModerationRun = { allow: 0, review: 0, block: 0, failed: 0, requests: 0, stoppedBy: null };
    if (!this.ai.isEnabled('llm:moderate')) return result;
    const due = batches(await this.due(PER_RUN), BATCH, (i) => i.attempts);
    if (due.length === 0) return result;
    for (const batch of due) {
      let answers: (Judgement | null)[];
      try {
        const answer = await this.ai.generate(moderationRequest(batch.map(({ title, body }) => moderatedText({ body, ...(title === null ? {} : { title }) }))), ModerationAnswer);
        answers = judgements(answer.items, batch.length);
      } catch (e) {
        if (!(e instanceof SourceError)) throw e;
        const failure = aiFailure(e);
        if (failure.kind === 'stop') {
          result.stoppedBy = failure.code;
          break;
        }
        answers = batch.map(() => null);
      }
      result.requests += 1;
      for (const [i, item] of batch.entries()) {
        const judgement = answers[i] ?? null;
        await this.save(item, judgement);
        result[judgement?.verdict ?? 'failed'] += 1;
      }
    }
    this.log.log(JSON.stringify(result));
    return result;
  }

  /** Nothing is written once the text was changed or deleted, or an admin has decided, while the AI was reading. */
  private async save(sent: Due, judgement: Judgement | null): Promise<void> {
    const written = await this.prisma.$transaction(async (tx) => {
      const target = await lockTarget(tx, sent.type, sent.id);
      if (!target || target.status === 'DELETED' || target.reviewedAt !== null || target.contentHash !== sent.contentHash) return [];
      if (!judgement) {
        const modAttempts = sent.attempts + 1;
        await updateTarget(tx, sent.type, sent.id, { modAttempts, modStatus: modAttempts >= MAX_ATTEMPTS ? 'SKIPPED' : 'PENDING' });
        return [];
      }
      const { verdict, categories } = judgement;
      const data = { modAttempts: 0, modStatus: verdict.toUpperCase() as Uppercase<typeof verdict>, modCategories: categories, modInputHash: sent.contentHash, modAt: new Date() };
      if (verdict === 'block' && target.status === 'PUBLISHED') {
        await changeStatus(tx, sent.type, target, 'HIDDEN', { ...data, hiddenBy: 'AI' });
        return this.notifier.moderationIn(tx, sent.type, target, 'HIDDEN');
      }
      await updateTarget(tx, sent.type, sent.id, data);
      return [];
    });
    await this.notifier.send(written);
  }
}
