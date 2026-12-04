import { IsDefined, IsInt, IsOptional, Max, Min } from 'class-validator';
import { IntParam, RequiredEnum, SymbolField } from '../../../common/validators';
import { cleanLine, OptionalUserText, UserText } from '../text';
import type { TargetType } from '../visibility';

const TARGET_TYPES = ['idea', 'mind', 'comment'] as const;
export const REPORT_REASONS = ['spam', 'scam', 'abuse', 'sexual', 'other'] as const;
export type ReportReasonName = (typeof REPORT_REASONS)[number];

export class CreateMindDto {
  @SymbolField() symbol!: string;
  @UserText(1, 1000) body!: string;
}
export class UpdateMindDto {
  @UserText(1, 1000) body!: string;
}

export class CreateCommentDto {
  @UserText(1, 2000) body!: string;
  @IsOptional() @IntParam() parentId?: number;
}
export class UpdateCommentDto {
  @UserText(1, 2000) body!: string;
}

export class SearchQueryDto {
  @UserText(2, 50, cleanLine) q!: string;
}

export class VoteDto {
  @RequiredEnum(['bull', 'bear']) side!: 'bull' | 'bear';
}

export class ReportDto {
  @RequiredEnum(TARGET_TYPES) targetType!: TargetType;
  @Max(2_147_483_647) @Min(1) @IsInt() @IsDefined() targetId!: number;
  @RequiredEnum(REPORT_REASONS) reason!: ReportReasonName;
  @OptionalUserText(300) note?: string;
}

export class ModerationTargetDto {
  @RequiredEnum(TARGET_TYPES) targetType!: TargetType;
  @IntParam() id!: number;
}
export class ModerationDecisionDto {
  @RequiredEnum(['restore', 'remove']) action!: 'restore' | 'remove';
}
