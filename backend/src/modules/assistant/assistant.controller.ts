import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AssistantActionsService } from './assistant-actions.service';
import { AssistantService } from './assistant.service';
import { ConversationIdParamDto, ListConversationsQueryDto, MessageIdParamDto, SendMessageDto } from './dto/assistant.dto';
import { DemoAllowed } from '../../common/demo/demo-allowed.decorator';

/** API.md §3.16 (user only; never public). No route here calls the LLM except `POST /assistant/messages`. */
@Controller('assistant')
@UseGuards(JwtAuthGuard)
export class AssistantController {
  constructor(
    private readonly assistant: AssistantService,
    private readonly actions: AssistantActionsService,
  ) {}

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
  @DemoAllowed()
  remove(@CurrentUser() u: AuthUser, @Param() p: ConversationIdParamDto) {
    return this.assistant.remove(u.id, p.id);
  }

  @Post('messages')
  @DemoAllowed()
  send(@CurrentUser() u: AuthUser, @Body() body: SendMessageDto) {
    return this.assistant.send(u.id, body);
  }

  /** The user's click on "Tạo": the only way an assistant draft becomes an alert. */
  @Post('messages/:id/confirm-alert')
  @DemoAllowed()
  confirm(@CurrentUser() u: AuthUser, @Param() p: MessageIdParamDto) {
    return this.actions.confirm(u.id, p.id);
  }

  @Post('messages/:id/dismiss')
  @DemoAllowed()
  @HttpCode(200)
  dismiss(@CurrentUser() u: AuthUser, @Param() p: MessageIdParamDto) {
    return this.actions.dismiss(u.id, p.id);
  }
}
