import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppError } from '../../common/app-error';
import { PrismaService } from '../../prisma/prisma.service';
import { AiService } from '../ai/ai.service';
import type { ChatContent } from '../ai/llm-provider.interface';
import { decodeKeyset, encodeKeyset, toPage, type Page } from '../community/cursor';
import { SymbolRegistry } from '../market/symbol-registry';
import { NewsService, type NewsItem } from '../news/news.service';
import { ResettableThrottlerStorage } from '../rate-limit/rate-limit.module';
import { CLOCK } from '../sources/call-budget.service';
import { TestResetRegistry } from '../sources/test-reset.registry';
import { runTurn, TurnError, type TurnInput, type TurnResult } from './assistant-loop';
import { assistantSystem } from './assistant.prompt';
import {
  CONVERSATIONS_PER_USER,
  HISTORY_MESSAGES,
  type AssistantAction,
  type AssistantMessageView,
  type AssistantStatus,
  type ConversationCard,
  type ConversationView,
  type StoredCitation,
  type StoredToolCall,
} from './assistant.types';
import type { ListConversationsQueryDto, SendMessageDto } from './dto/assistant.dto';
import { conversationTitle, historyText } from './postprocess';
import { AssistantToolsService } from './tools/assistant-tools.service';
import { DemoQuotaService } from '../demo/demo-quota.service';

/** Decision §2: per user 30 messages per UTC day (counted from the stored user messages) and 6 per minute. */
export const ASSISTANT_DAILY_MESSAGES = 30;
export const ASSISTANT_PER_MINUTE = 6;
const MINUTE = 60_000;
const DAY = 86_400_000;
const LIST_DEFAULT = 20;

const CARD = { id: true, title: true, updatedAt: true } satisfies Prisma.AssistantConversationSelect;
const MESSAGE = { id: true, role: true, text: true, toolCalls: true, citations: true, action: true, dataAt: true, createdAt: true } satisfies Prisma.AssistantMessageSelect;
type CardRow = Prisma.AssistantConversationGetPayload<{ select: typeof CARD }>;
type MessageRow = Prisma.AssistantMessageGetPayload<{ select: typeof MESSAGE }>;

export type SendResult = { conversation: ConversationCard; userMessage: AssistantMessageView; assistantMessage: AssistantMessageView };

const startOfUtcDay = (at: Date): Date => new Date(Math.floor(at.getTime() / DAY) * DAY);
const toCard = (r: CardRow): ConversationCard => ({ id: r.id, title: r.title, updatedAt: r.updatedAt.toISOString() });

/**
 * The assistant (reviews/phase-7f-assistant.decision.md, API.md §3.16): limits, one message in progress per user, the turn
 * (`assistant-loop.ts`), and storage only after a successful answer. Nothing about the user reaches the model: the context is the
 * system prompt, the time, the viewed pair, the last 10 messages of the conversation and the new message.
 */
@Injectable()
export class AssistantService implements OnModuleInit {
  private readonly log = new Logger('Assistant');
  /** Users with a message in progress (one backend instance, ARCHITECTURE §10). */
  private readonly busy = new Set<number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly tools: AssistantToolsService,
    private readonly registry: SymbolRegistry,
    private readonly news: NewsService,
    private readonly limits: ResettableThrottlerStorage,
    private readonly resets: TestResetRegistry,
    @Inject(CLOCK) private readonly clock: () => Date,
    private readonly demoQuota: DemoQuotaService,
  ) {}

  onModuleInit(): void {
    this.resets.register(async () => this.busy.clear());
  }

  async status(userId: number): Promise<AssistantStatus> {
    const now = this.clock();
    const remaining = (await this.demoQuota.remaining(userId, 'assistant', now)) ?? Math.max(0, ASSISTANT_DAILY_MESSAGES - (await this.usedToday(userId, now)));
    return { enabled: this.ai.isEnabled('llm:assistant'), remainingToday: remaining };
  }

  /** `POST /assistant/messages`: check order off → conversation → busy → daily → minute; stored only when the answer succeeded. */
  async send(userId: number, dto: SendMessageDto): Promise<SendResult> {
    if (!this.ai.isEnabled('llm:assistant')) throw new AppError('ASSISTANT_OFF');
    const conversationId = dto.conversationId ?? null;
    const history = conversationId === null ? [] : await this.history(userId, conversationId);
    if (this.busy.has(userId)) throw new AppError('ASSISTANT_BUSY');
    this.busy.add(userId);
    try {
      const receivedAt = this.clock();
      if ((await this.usedToday(userId, receivedAt)) >= ASSISTANT_DAILY_MESSAGES) {
        throw new AppError('RATE_LIMITED', undefined, Math.ceil((startOfUtcDay(receivedAt).getTime() + DAY - receivedAt.getTime()) / 1000));
      }
      const giveBack = await this.demoQuota.reserve(userId, 'assistant', receivedAt); // the demo account: 5 a day
      try {
        const { isBlocked, timeToExpire } = await this.limits.increment(`assistant:${userId}`, MINUTE, ASSISTANT_PER_MINUTE);
        if (isBlocked) throw new AppError('RATE_LIMITED', undefined, timeToExpire);
        const viewed = dto.context?.symbol;
        const symbol = viewed !== undefined && (await this.registry.get(viewed)) !== undefined ? viewed : null;
        const result = await this.turn({ system: assistantSystem(dto.locale, receivedAt, symbol), history, text: dto.text, locale: dto.locale, userId });
        return await this.store(userId, conversationId, dto.text, receivedAt, result);
      } catch (e) {
        await giveBack(); // nothing was stored
        throw e;
      }
    } finally {
      this.busy.delete(userId);
    }
  }

  /** One turn without storage (also the evaluation runner's entry point). Logs counts and codes, never a text. */
  async turn(input: TurnInput): Promise<TurnResult> {
    const deps = { chat: this.ai.chat.bind(this.ai), runTool: this.tools.run.bind(this.tools), now: () => this.clock().getTime() };
    try {
      const result = await runTurn(deps, input);
      this.log.log(JSON.stringify({ task: 'assistant', requests: result.requests, tools: result.toolCalls.map((t) => (t.ok ? t.name : `${t.name}:${t.code}`)), result: 'ok' }));
      return result;
    } catch (e) {
      if (e instanceof TurnError) this.log.log(JSON.stringify({ task: 'assistant', result: e.code, reason: e.reason }));
      throw e;
    }
  }

  async list(userId: number, q: ListConversationsQueryDto): Promise<Page<ConversationCard>> {
    const limit = q.limit ?? LIST_DEFAULT;
    const c = q.cursor === undefined ? null : decodeKeyset(q.cursor);
    const rows = await this.prisma.assistantConversation.findMany({
      where: { userId, ...(c === null ? {} : { OR: [{ updatedAt: { lt: c.at } }, { updatedAt: c.at, id: { lt: c.id } }] }) },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: CARD,
    });
    return toPage(rows, limit, toCard, (r) => encodeKeyset({ at: r.updatedAt, id: r.id }));
  }

  async get(userId: number, id: number): Promise<ConversationView> {
    const row = await this.prisma.assistantConversation.findFirst({
      where: { id, userId },
      select: { id: true, title: true, messages: { orderBy: { id: 'asc' }, select: MESSAGE } },
    });
    if (!row) throw new AppError('CONVERSATION_NOT_FOUND');
    return { id: row.id, title: row.title, messages: await this.views(row.messages) };
  }

  async remove(userId: number, id: number): Promise<{ id: number }> {
    const { count } = await this.prisma.assistantConversation.deleteMany({ where: { id, userId } });
    if (count === 0) throw new AppError('CONVERSATION_NOT_FOUND');
    return { id };
  }

  /** Stored user messages of this user since UTC midnight (decision §2: deleting a conversation lowers the count). */
  private usedToday(userId: number, at: Date): Promise<number> {
    return this.prisma.assistantMessage.count({ where: { role: 'USER', createdAt: { gte: startOfUtcDay(at) }, conversation: { userId } } });
  }

  /** The last 10 stored messages as plain text, oldest first; another user's conversation does not exist. */
  private async history(userId: number, conversationId: number): Promise<ChatContent[]> {
    const conv = await this.prisma.assistantConversation.findFirst({
      where: { id: conversationId, userId },
      select: { messages: { orderBy: { id: 'desc' }, take: HISTORY_MESSAGES, select: { role: true, text: true } } },
    });
    if (!conv) throw new AppError('CONVERSATION_NOT_FOUND');
    const messages = [...conv.messages].reverse();
    // Gemini expects the conversation to start with a user turn.
    while (messages.length > 0 && messages[0].role !== 'USER') messages.shift();
    return messages.map((m) => (m.role === 'USER' ? { role: 'user', parts: [{ text: m.text }] } : { role: 'model', parts: [{ text: historyText(m.text) }] }));
  }

  /** One transaction: the conversation (created, capped at 50, or still existing), both messages, the conversation's new time. */
  private async store(userId: number, conversationId: number | null, text: string, receivedAt: Date, r: TurnResult): Promise<SendResult> {
    const { card, user, answer } = await this.prisma.$transaction(async (tx) => {
      let id: number;
      if (conversationId === null) {
        id = (await tx.assistantConversation.create({ data: { userId, title: conversationTitle(text) }, select: { id: true } })).id;
        const excess = await tx.assistantConversation.findMany({ where: { userId }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], skip: CONVERSATIONS_PER_USER, select: { id: true } });
        if (excess.length > 0) await tx.assistantConversation.deleteMany({ where: { id: { in: excess.map((e) => e.id) } } });
      } else {
        const found = await tx.assistantConversation.findFirst({ where: { id: conversationId, userId }, select: { id: true } });
        if (!found) throw new AppError('CONVERSATION_NOT_FOUND'); // deleted while the answer was being made
        id = found.id;
      }
      const user = await tx.assistantMessage.create({ data: { conversationId: id, role: 'USER', text, createdAt: receivedAt }, select: MESSAGE });
      const answer = await tx.assistantMessage.create({
        data: {
          conversationId: id,
          role: 'ASSISTANT',
          text: r.text,
          toolCalls: r.toolCalls as Prisma.InputJsonValue,
          citations: r.citations as Prisma.InputJsonValue,
          action: r.action === null ? Prisma.DbNull : (r.action as Prisma.InputJsonValue),
          dataAt: r.dataAt === null ? null : new Date(r.dataAt),
          model: this.ai.model.slice(0, 60),
          requests: r.requests,
          tokensIn: r.tokensIn,
          tokensOut: r.tokensOut,
        },
        select: MESSAGE,
      });
      const card = await tx.assistantConversation.update({ where: { id }, data: { updatedAt: new Date() }, select: CARD });
      return { card, user, answer };
    });
    const [userMessage, assistantMessage] = await this.views([user, answer]);
    return { conversation: toCard(card), userMessage, assistantMessage };
  }

  /** API.md §2 `AssistantMessage`; citations resolved to the stored article, or null when the retention deleted it. */
  async views(rows: MessageRow[]): Promise<AssistantMessageView[]> {
    const ids = rows.flatMap((r) => (r.citations as StoredCitation[]).map((c) => c.newsId));
    const items: Map<number, NewsItem> = ids.length === 0 ? new Map() : await this.news.itemsByIds(ids);
    return rows.map((r) => ({
      id: r.id,
      role: r.role === 'USER' ? 'user' : 'assistant',
      text: r.text,
      toolCalls: (r.toolCalls as StoredToolCall[]).map((t) => ({ name: t.name, args: t.args, ok: t.ok, code: t.code ?? null })),
      citations: (r.citations as StoredCitation[]).map((c) => ({ n: c.n, news: items.get(c.newsId) ?? null })),
      action: (r.action as AssistantAction | null) ?? null,
      dataAt: r.dataAt === null ? null : r.dataAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
    }));
  }
}
