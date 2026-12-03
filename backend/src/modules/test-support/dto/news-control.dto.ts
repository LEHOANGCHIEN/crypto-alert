import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDefined, IsOptional, IsString, Matches, MaxLength, ValidateNested } from 'class-validator';
import { TextField } from '../../../common/validators';

const TOO_LONG = (max: number) => ({ context: { code: 'TOO_LONG', params: { max } } });

export class MockNewsItemDto {
  @TextField(1, 1000) title!: string;
  @TextField(1, 2000) link!: string;
  @MaxLength(20_000, TOO_LONG(20_000)) @IsString() @IsOptional() description?: string;
  /** HTML of `content:encoded`. */
  @MaxLength(60_000, TOO_LONG(60_000)) @IsString() @IsOptional() content?: string;
  /** null / missing = the feed has no date. */
  @MaxLength(60, TOO_LONG(60)) @IsString() @IsOptional() publishedAt?: string | null;
}

/** POST /test/news/feed */
export class NewsFeedDto {
  @TextField(1, 40) source!: string;
  @ValidateNested({ each: true }) @Type(() => MockNewsItemDto) @ArrayMaxSize(100) @IsArray() @IsDefined() items!: MockNewsItemDto[];
  @Matches(/^[A-Z][A-Z0-9_]{1,30}$/, { context: { code: 'INVALID_TYPE' } }) @IsString() @IsOptional() error?: string | null;
}
