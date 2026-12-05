import { RequiredEnum } from '../../../common/validators';
import { cleanLine, UserText } from '../../community/text';

/** POST /screener/parse (API.md §3.12): one line of plain user text, 3–300 characters after cleaning. */
export class ScreenerParseDto {
  @UserText(3, 300, cleanLine) text!: string;
  /** The language of the page; the description is converted the same way in both (the result is cached by text only). */
  @RequiredEnum(['vi', 'en']) locale!: 'vi' | 'en';
}
