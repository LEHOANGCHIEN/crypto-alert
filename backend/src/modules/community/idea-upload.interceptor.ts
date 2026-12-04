import { CallHandler, ExecutionContext, HttpException, Injectable } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Observable } from 'rxjs';
import { AppError } from '../../common/app-error';
import { IMAGE_MAX_BYTES } from './image-info';

/** One file `image` (≤ 1 MB, in memory) and one text field `data` (≤ 64 KB); anything else in the form is refused while it is being read. */
const Upload = FileInterceptor('image', { limits: { fileSize: IMAGE_MAX_BYTES, files: 1, fields: 1, parts: 2, fieldSize: 64 * 1024, fieldNameSize: 20 } });

@Injectable()
export class IdeaUploadInterceptor extends Upload {
  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    try {
      return await (super.intercept(context, next) as Promise<Observable<unknown>>);
    } catch (e) {
      throw e instanceof HttpException ? new AppError('IMAGE_INVALID') : e;
    }
  }
}
