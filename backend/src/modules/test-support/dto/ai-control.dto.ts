import { IsBoolean, IsDefined, IsInt, Max, Min } from 'class-validator';
import { OptionalEnum, RequiredEnum } from '../../../common/validators';
import { AI_BUDGET_KEYS, type AiBudgetKey } from '../../ai/ai.service';
import { AI_TASKS } from '../../ai/llm-provider.interface';
import { MOCK_FAIL_MODES, type MockCallKind, type MockFailMode } from '../../ai/mock-llm.provider';

const RANGE = (min: number, max: number) => ({ context: { code: 'OUT_OF_RANGE', params: { min, max } } });

/** POST /test/ai/enabled */
export class AiEnabledDto {
  @IsBoolean() @IsDefined() enabled!: boolean;
}

/** POST /test/ai/fail-next */
export class AiFailNextDto {
  @RequiredEnum([...AI_TASKS, 'embed']) task!: MockCallKind;
  @Max(100, RANGE(1, 100)) @Min(1, RANGE(1, 100)) @IsInt() @IsDefined() count!: number;
  @OptionalEnum(MOCK_FAIL_MODES) mode?: MockFailMode;
}

/** POST /test/ai/budget */
export class AiBudgetDto {
  @RequiredEnum(AI_BUDGET_KEYS) key!: AiBudgetKey;
  @Max(100_000, RANGE(0, 100_000)) @Min(0, RANGE(0, 100_000)) @IsInt() @IsDefined() limit!: number;
}

/** POST /test/ai/hold (7f): while `hold` is true the mock's assistant rounds wait (a message stays in progress, no sleeps). */
export class AiHoldDto {
  @IsBoolean() @IsDefined() hold!: boolean;
}
