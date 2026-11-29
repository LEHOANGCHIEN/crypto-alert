import { RequiredEnum, SymbolField } from '../../../common/validators';
import { CAP_RANGES, type CapRange } from '../../catalog/coin-profile.service';

export const TECHNICALS_INTERVALS = ['1h', '4h', '1d', '1w'] as const;
export type TechnicalsInterval = (typeof TECHNICALS_INTERVALS)[number];

export class SymbolParamDto {
  @SymbolField() symbol!: string;
}

export class MarketCapRangeQueryDto {
  @RequiredEnum(CAP_RANGES) range!: CapRange;
}

export class TechnicalsQueryDto {
  @RequiredEnum(TECHNICALS_INTERVALS) interval!: TechnicalsInterval;
}
