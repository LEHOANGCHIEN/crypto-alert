import { OptionalIntRange, RequiredEnum } from '../../../common/validators';
import type { HistoryRange } from '../catalog.service';

export class HistoryQueryDto {
  @RequiredEnum(['1D', '1W', '1M', 'ALL']) range!: HistoryRange;
}

export class CoinsQueryDto {
  @OptionalIntRange(1, 250) limit?: number;
}
