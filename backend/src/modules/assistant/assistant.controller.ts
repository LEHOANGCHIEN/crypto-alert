import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AssistantService } from './assistant.service';
import { ConversationIdParamDto, ListConversationsQueryDto, SendMessageDto } from './dto/assistant.dto';

/** API.md §3.16 (user only; never public). No route here calls the LLM except `POST /assistant/messages`. */
@Controller('assistant')
@UseGuards(JwtAuthGuard)
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Get('status')
  status(@CurrentUser() u: AuthUser) {
    return this.assistant.status(u.id);
  }

  @Get('conversations')
  list(@CurrentUser() u: AuthUser, @Query() q: ListConversationsQueryDto) {
    return this.assistant.list(u.id, q);
  }

  @Get('conversations/:id')
  get(@CurrentUser() u: AuthUser, @Param() p: ConversationIdParamDto) {
    return this.assistant.get(u.id, p.id);
  }

  @Delete('conversations/:id')
  remove(@CurrentUser() u: AuthUser, @Param() p: ConversationIdParamDto) {
    return this.assistant.remove(u.id, p.id);
  }

  @Post('messages')
  send(@CurrentUser() u: AuthUser, @Body() body: SendMessageDto) {
    return this.assistant.send(u.id, body);
  }
}
