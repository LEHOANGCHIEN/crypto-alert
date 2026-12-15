import { Body, Controller, Post } from '@nestjs/common';
import { IsDefined, IsInt, Max, Min } from 'class-validator';
import { AppError } from '../../common/app-error';
import { EmailField } from '../../common/validators';
import { PrismaService } from '../../prisma/prisma.service';

const RANGE = { context: { code: 'OUT_OF_RANGE', params: { min: 1, max: 50 } } };

/** POST /test/assistant/seed (7f) */
export class AssistantSeedDto {
  @EmailField() email!: string;
  @Max(50, RANGE) @Min(1, RANGE) @IsInt() @IsDefined() count!: number;
}

/**
 * API.md §3.8 (Phase 7f, plan §12): stores `count` question/answer pairs created now in one new conversation of the user, so a test
 * reaches the real daily limit (30 stored user messages per UTC day) without 30 real requests and without changing any limit.
 */
@Controller('test/assistant')
export class AssistantControlController {
  constructor(private readonly prisma: PrismaService) {}

  @Post('seed')
  async seed(@Body() { email, count }: AssistantSeedDto) {
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) throw new AppError('USER_NOT_FOUND');
    const now = new Date();
    const conversation = await this.prisma.assistantConversation.create({
      data: {
        userId: user.id,
        title: 'Seeded conversation',
        messages: {
          create: Array.from({ length: count }, (_, i) => [
            { role: 'USER' as const, text: `Seeded question ${i + 1}`, createdAt: now },
            { role: 'ASSISTANT' as const, text: `Seeded answer ${i + 1}`, createdAt: now },
          ]).flat(),
        },
      },
      select: { id: true },
    });
    return { conversationId: conversation.id };
  }
}
