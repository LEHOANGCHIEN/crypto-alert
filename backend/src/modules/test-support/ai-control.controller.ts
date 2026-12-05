import { Body, Controller, Get, Inject, Post } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { AiService } from '../ai/ai.service';
import { LLM_PROVIDER, type LlmProvider } from '../ai/llm-provider.interface';
import { MockLlmProvider } from '../ai/mock-llm.provider';
import { AiBudgetDto, AiEnabledDto, AiFailNextDto, AiHoldDto } from './dto/ai-control.dto';

/** The mock LLM of API.md §3.8 (Phase 7d). */
@Controller('test/ai')
export class AiControlController {
  constructor(
    @Inject(LLM_PROVIDER) private readonly provider: LlmProvider,
    private readonly ai: AiService,
  ) {}

  private mock(): MockLlmProvider {
    if (!(this.provider instanceof MockLlmProvider)) throw new AppError('NOT_FOUND');
    return this.provider;
  }

  @Get('calls')
  calls() {
    return this.mock().calls();
  }

  @Post('enabled')
  enabled(@Body() body: AiEnabledDto) {
    this.mock().setEnabled(body.enabled);
    return { ok: true };
  }

  @Post('fail-next')
  failNext(@Body() body: AiFailNextDto) {
    this.mock().failNext(body.task, body.count, body.mode ?? 'invalid-json');
    return { ok: true };
  }

  @Post('hold')
  hold(@Body() body: AiHoldDto) {
    this.mock().setHold(body.hold);
    return { ok: true };
  }

  @Post('budget')
  budget(@Body() body: AiBudgetDto) {
    this.mock(); // only next to the mock
    this.ai.overrideBudget(body.key, body.limit);
    return { ok: true };
  }
}
