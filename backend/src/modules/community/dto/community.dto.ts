import { IsOptional } from 'class-validator';
import { IntParam, RequiredEnum, SymbolField } from '../../../common/validators';
import { cleanLine, UserText } from '../text';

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
