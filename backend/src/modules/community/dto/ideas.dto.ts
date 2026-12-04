import { Transform } from 'class-transformer';
import { IsDefined, IsIn, IsOptional, ValidateIf } from 'class-validator';
import { IntParam, OptionalEnum, OptionalIntRange, OptionalSymbolField, OptionalTextField, RequiredEnum, SymbolField } from '../../../common/validators';
import { CHART_INTERVALS, type ChartInterval } from '../chart-state';
import { cleanLine, EmptyableUserText, UserText } from '../text';

export const DIRECTIONS = ['long', 'short', 'neutral'] as const;
export type DirectionName = (typeof DIRECTIONS)[number];

export class IdParamDto {
  @IntParam() id!: number;
}

export class PageQueryDto {
  @OptionalTextField(1, 100) cursor?: string;
  @OptionalIntRange(1, 50) limit?: number;
}

class FeedQueryDto extends PageQueryDto {
  @OptionalSymbolField() symbol?: string;
  @OptionalTextField(1, 50) author?: string;
  /** The caller's own items, also the hidden and removed ones. */
  @IsIn([true], { context: { code: 'INVALID_ENUM' } }) @IsOptional() @Transform(({ value }) => (value === 'true' ? true : value)) mine?: true;
}

export class IdeasQueryDto extends FeedQueryDto {
  @OptionalEnum(['latest', 'popular', 'following']) sort?: 'latest' | 'popular' | 'following';
}

export class MindsQueryDto extends FeedQueryDto {
  @OptionalEnum(['latest', 'following']) sort?: 'latest' | 'following';
}

/** The JSON text of the form field `data` of `POST /ideas`. `chartState` is checked by `parseChartState`. */
export class CreateIdeaDto {
  @SymbolField() symbol!: string;
  @RequiredEnum(CHART_INTERVALS) interval!: ChartInterval;
  @RequiredEnum(DIRECTIONS) direction!: DirectionName;
  @UserText(3, 120, cleanLine) title!: string;
  /** Optional: left out or only spaces is stored as an empty text. */
  @EmptyableUserText(5000) body?: string;
  @IsDefined() chartState!: unknown;
}

export class UpdateIdeaDto {
  @ValidateIf((_, v) => v !== undefined) @UserText(3, 120, cleanLine) title?: string;
  @ValidateIf((_, v) => v !== undefined) @RequiredEnum(DIRECTIONS) direction?: DirectionName;
  @EmptyableUserText(5000) body?: string;
}
