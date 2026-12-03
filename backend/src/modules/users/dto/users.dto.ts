import { IsBoolean, IsOptional } from 'class-validator';
import { IsTimezone, OptionalEnum, TextField } from '../../../common/validators';

export class UpdateProfileDto {
  @TextField(2, 50) displayName!: string;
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
