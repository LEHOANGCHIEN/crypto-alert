import { IsBoolean, IsDefined } from 'class-validator';
import { EmailField } from '../../../common/validators';

/** POST /test/email/enabled */
export class EmailEnabledDto {
  @IsBoolean() @IsDefined() enabled!: boolean;
}

/** POST /test/email/expire-tokens */
export class ExpireTokensDto {
  @EmailField() email!: string;
}

