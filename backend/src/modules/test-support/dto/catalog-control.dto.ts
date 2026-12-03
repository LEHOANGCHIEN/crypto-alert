import { IsDefined, IsString, MaxLength, ValidateIf } from 'class-validator';
import { TextField } from '../../../common/validators';

/** POST /test/catalog/profile-description */
export class ProfileDescriptionDto {
  @TextField(1, 100) coingeckoId!: string;
  /** null = no English description. */
  @ValidateIf((o: ProfileDescriptionDto) => o.description !== null)
  @MaxLength(3000, { context: { code: 'TOO_LONG', params: { max: 3000 } } })
  @IsString()
  @IsDefined()
  description!: string | null;
}
