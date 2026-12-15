import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AppError } from '../../common/app-error';
import { flattenValidationErrors } from '../../common/validation';
import { PrismaService } from '../../prisma/prisma.service';
import { AlertsService } from '../alerts/alerts.service';
import { CreateAlertDto } from '../alerts/dto/alerts.dto';
import { AssistantService } from './assistant.service';
import type { AlertDraftAction, AssistantAction, AssistantMessageView } from './assistant.types';

const MESSAGE = { id: true, role: true, text: true, toolCalls: true, citations: true, action: true, dataAt: true, createdAt: true } satisfies Prisma.AssistantMessageSelect;

/**
 * The only writes the assistant leads to, and only by a user's click (reviews/phase-7f-assistant.decision.md §5): "Tạo" creates the
 * drafted alert through the same `AlertsService` checks and insert as `POST /alerts`; "Huỷ" dismisses the draft. Both lock the
 * message row, so a draft is created at most once.
 */
@Injectable()
export class AssistantActionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertsService,
    private readonly assistant: AssistantService,
  ) {}

  /** `POST /assistant/messages/:id/confirm-alert` → 201 `{ alert, message }`. Any error rolls back: the card stays pending. */
  async confirm(userId: number, messageId: number) {
    const { alert, row } = await this.prisma.$transaction(async (tx) => {
      const draft = await this.lockedDraft(tx, userId, messageId);
      const input = plainToInstance(CreateAlertDto, { symbol: draft.symbol, condition: draft.condition, targetPrice: draft.targetPrice });
      const errors = await validate(input, { whitelist: true, forbidNonWhitelisted: true, stopAtFirstError: true });
      if (errors.length > 0) throw new AppError('VALIDATION_ERROR', flattenValidationErrors(errors)); // the first check of POST /alerts
      const alert = await this.alerts.insert(tx, userId, input);
      const done: AlertDraftAction = { ...draft, status: 'created', alertId: alert.id };
      const row = await tx.assistantMessage.update({ where: { id: messageId }, data: { action: done as Prisma.InputJsonValue }, select: MESSAGE });
      return { alert, row };
    });
    this.alerts.index(userId, alert); // after the commit, as POST /alerts does
    return { alert, message: await this.view(row) };
  }

  /** `POST /assistant/messages/:id/dismiss` → 200 `AssistantMessage`. */
  async dismiss(userId: number, messageId: number): Promise<AssistantMessageView> {
    const row = await this.prisma.$transaction(async (tx) => {
      const draft = await this.lockedDraft(tx, userId, messageId);
      const dismissed: AlertDraftAction = { ...draft, status: 'dismissed' };
      return tx.assistantMessage.update({ where: { id: messageId }, data: { action: dismissed as Prisma.InputJsonValue }, select: MESSAGE });
    });
    return this.view(row);
  }

  /** The pending alert draft of this user's answer, its row locked until the transaction ends. */
  private async lockedDraft(tx: Prisma.TransactionClient, userId: number, messageId: number): Promise<AlertDraftAction> {
    const rows = await tx.$queryRaw<{ action: AssistantAction | null }[]>`
      SELECT m.action FROM assistant_messages m JOIN assistant_conversations c ON c.id = m.conversation_id
      WHERE m.id = ${messageId} AND c.user_id = ${userId} AND m.role = 'ASSISTANT' FOR UPDATE OF m`;
    const action = rows[0]?.action ?? null;
    if (action === null || action.type !== 'alert') throw new AppError('ASSISTANT_MESSAGE_NOT_FOUND');
    if (action.status !== 'pending') throw new AppError('ACTION_ALREADY_DONE');
    return action;
  }

  private async view(row: Prisma.AssistantMessageGetPayload<{ select: typeof MESSAGE }>): Promise<AssistantMessageView> {
    return (await this.assistant.views([row]))[0];
  }
}
