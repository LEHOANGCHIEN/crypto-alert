import { Transform } from 'class-transformer';
import { IsBoolean, IsNotIn, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { IsTimezone, OptionalEnum, TextField } from '../../../common/validators';
import { RESERVED_USERNAMES, USERNAME_PATTERN } from '../username';

export class UpdateProfileDto {
  @ValidateIf((_, v) => v !== undefined)
  @TextField(2, 50)
  displayName?: string;

  @ValidateIf((_, v) => v !== undefined)
  @IsNotIn(RESERVED_USERNAMES as string[], { context: { code: 'RESERVED' } })
  @Matches(USERNAME_PATTERN, { context: { code: 'INVALID_FORMAT' } })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  username?: string;

  /** `null` or an empty text removes it (IsOptional skips null). One line. */
  @MaxLength(160, { context: { code: 'TOO_LONG', params: { max: 160 } } })
  @IsString()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s\p{Cc}]+/gu, ' ').trim() || null : value))
  bio?: string | null;
}

export class UpdateSettingsDto {
  @OptionalEnum(['vi', 'en']) locale?: 'vi' | 'en';
  @OptionalEnum(['dark', 'light', 'system']) theme?: 'dark' | 'light' | 'system';
  @IsTimezone() timezone?: string;
  @OptionalEnum(['sm', 'md', 'lg', 'xl']) fontSize?: 'sm' | 'md' | 'lg' | 'xl';
  @IsBoolean() @IsOptional() reduceMotion?: boolean;
  /** `null` = follow the language (IsOptional skips null, so it reaches the service). */
  @OptionalEnum(['comma_decimal', 'dot_decimal']) numberFormat?: 'comma_decimal' | 'dot_decimal' | null;
  @OptionalEnum(['1m', '15m', '1h', '4h', '1d']) defaultInterval?: '1m' | '15m' | '1h' | '4h' | '1d';
}
