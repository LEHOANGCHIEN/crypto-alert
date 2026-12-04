import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Response } from 'express';
import type {} from 'multer'; // Express.Multer.File
import { AppError } from '../../common/app-error';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard, OptionalJwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { createValidationPipe } from '../../common/validation';
import { CreateIdeaDto, IdeasQueryDto, IdParamDto, UpdateIdeaDto } from './dto/ideas.dto';
import { IdeaUploadInterceptor } from './idea-upload.interceptor';
import { IdeasService } from './ideas.service';
import { VerifiedEmailGuard } from './verified-email.guard';
import type { Viewer } from './visibility';

const pipe = createValidationPipe();

/** The form field `data` is JSON text; it goes through the same validation as a JSON body. */
async function parseData(raw: unknown): Promise<CreateIdeaDto> {
  let value: unknown;
  try {
    value = typeof raw === 'string' ? JSON.parse(raw) : undefined;
  } catch {
    value = undefined;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new AppError('VALIDATION_ERROR', [{ field: 'data', code: raw === undefined ? 'REQUIRED' : 'INVALID_FORMAT' }]);
  return (await pipe.transform(value, { type: 'body', metatype: CreateIdeaDto })) as CreateIdeaDto;
}

/** API.md §3.15. The guards run before the upload is read. */
@Controller('ideas')
export class IdeasController {
  constructor(private readonly ideas: IdeasService) {}

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  list(@Query() q: IdeasQueryDto, @CurrentUser() viewer: Viewer) {
    return this.ideas.list(q, viewer);
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  get(@Param() p: IdParamDto, @CurrentUser() viewer: Viewer) {
    return this.ideas.get(p.id, viewer);
  }

  /** Raw bytes, no envelope. The type is the one found in the bytes, and the browser must not guess another one. */
  @Get(':id/image')
  @UseGuards(OptionalJwtAuthGuard)
  async image(@Param() p: IdParamDto, @CurrentUser() viewer: Viewer, @Res() res: Response): Promise<void> {
    const { bytes, mime, cacheControl } = await this.ideas.image(p.id, viewer);
    res.set({ 'Content-Type': mime, 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline', 'Cache-Control': cacheControl }).send(Buffer.from(bytes));
  }

  @Post()
  @UseGuards(JwtAuthGuard, VerifiedEmailGuard)
  @UseInterceptors(IdeaUploadInterceptor)
  async create(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown> | undefined, @UploadedFile() file: Express.Multer.File | undefined) {
    return this.ideas.create(user.id, await parseData(body?.data), file?.buffer);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  update(@Param() p: IdParamDto, @CurrentUser() user: AuthUser, @Body() dto: UpdateIdeaDto) {
    return this.ideas.update(p.id, user, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  remove(@Param() p: IdParamDto, @CurrentUser() user: AuthUser) {
    return this.ideas.remove(p.id, user);
  }
}
