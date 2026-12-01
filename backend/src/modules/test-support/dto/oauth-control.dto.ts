import { IsBoolean, IsDefined, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/** GET /test/oauth/google/authorize?state= (API.md §3.8) */
export class AuthorizeQueryDto {
  @MaxLength(200, { context: { code: 'TOO_LONG', params: { max: 200 } } }) @IsString() @IsNotEmpty() @IsDefined() state!: string;
}

/** POST /test/oauth/google/next-identity — values are kept exactly as sent (the email is not lower-cased on purpose). */
export class NextIdentityDto {
  @MaxLength(255, { context: { code: 'TOO_LONG', params: { max: 255 } } }) @IsString() @IsNotEmpty() @IsDefined() sub!: string;
  @MaxLength(254, { context: { code: 'TOO_LONG', params: { max: 254 } } }) @IsString() @IsNotEmpty() @IsDefined() email!: string;
  @IsBoolean() @IsDefined() emailVerified!: boolean;
  @MaxLength(200, { context: { code: 'TOO_LONG', params: { max: 200 } } }) @IsString() @IsOptional() name?: string;
}

/** POST /test/oauth/google/enabled */
export class GoogleEnabledDto {
  @IsBoolean() @IsDefined() enabled!: boolean;
}
