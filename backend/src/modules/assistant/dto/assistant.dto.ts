import { Type } from 'class-transformer';
import { IsObject, IsOptional, ValidateNested } from 'class-validator';
import { IntParam, OptionalIntRange, OptionalSymbolField, OptionalTextField, RequiredEnum } from '../../../common/validators';
import { UserText } from '../../community/text';
import { USER_TEXT_MAX } from '../assistant.types';

export const ASSISTANT_LOCALES = ['vi', 'en'] as const;

/** GET /assistant/conversations */
export class ListConversationsQueryDto {
  @OptionalTextField(1, 100) cursor?: string;
  @OptionalIntRange(1, 50) limit?: number;
}

export class ConversationIdParamDto {
  @IntParam() id!: number;
}

export class MessageIdParamDto {
  @IntParam() id!: number;
}

export class MessageContextDto {
  /** The pair the user is looking at; sent to the model only when it is a TRADING pair. */
  @OptionalSymbolField() symbol?: string;
}

/** POST /assistant/messages (API.md §3.16). The text is plain user text (trimmed, line breaks kept), 1–1000 characters. */
export class SendMessageDto {
  @IsOptional() @IntParam() conversationId?: number;
  @UserText(1, USER_TEXT_MAX) text!: string;
  @RequiredEnum(ASSISTANT_LOCALES) locale!: (typeof ASSISTANT_LOCALES)[number];
  @IsOptional() @IsObject() @ValidateNested() @Type(() => MessageContextDto) context?: MessageContextDto;
}
