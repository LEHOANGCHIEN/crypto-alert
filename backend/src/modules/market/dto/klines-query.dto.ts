import { OptionalIntRange, RequiredEnum, SymbolField } from '../../../common/validators';
import type { Interval } from '../market.types';

/** Sockets and test endpoints. */
export const INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d'] as const;
/** `GET /market/klines` and `GET /symbols/:symbol/technicals` also accept weekly candles (SPEC §4). */
export const KLINE_INTERVALS = [...INTERVALS, '1w'] as const;

export class KlinesQueryDto {
  @SymbolField() symbol!: string;
  @RequiredEnum(KLINE_INTERVALS) interval!: Interval;
  @OptionalIntRange(1, 1000) limit?: number;
}
