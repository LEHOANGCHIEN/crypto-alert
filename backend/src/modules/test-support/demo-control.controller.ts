import { Body, Controller, Post } from '@nestjs/common';
import { IsBoolean, IsDefined } from 'class-validator';
import { AppError } from '../../common/app-error';
import { EmailField } from '../../common/validators';
import { PrismaService } from '../../prisma/prisma.service';
import { DemoService } from '../demo/demo.service';

class DemoEnabledDto {
  @IsBoolean() @IsDefined() enabled!: boolean;
}
class DemoFlagDto {
  @EmailField() email!: string;
  @IsBoolean() @IsDefined() isDemo!: boolean;
}

/** API.md §3.8 (demo account, Phase 8). */
@Controller('test/demo')
export class DemoControlController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly demo: DemoService,
  ) {}

  /** `DEMO_ACCOUNT` for this run; `POST /test/reset` goes back to the configured value. */
  @Post('enabled')
  enabled(@Body() { enabled }: DemoEnabledDto) {
    this.demo.setEnabled(enabled);
    return { ok: true };
  }

  @Post('flag')
  async flag(@Body() { email, isDemo }: DemoFlagDto) {
    const { count } = await this.prisma.user.updateMany({ where: { email }, data: { isDemo } });
    if (count === 0) throw new AppError('USER_NOT_FOUND');
    return { ok: true };
  }

  /** The reset of the start-up task and the daily job. */
  @Post('reset')
  async reset() {
    await this.demo.reset();
    return { ok: true };
  }
}
