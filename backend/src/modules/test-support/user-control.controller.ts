import { Body, Controller, Post } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { EmailField, RequiredEnum } from '../../common/validators';
import { PrismaService } from '../../prisma/prisma.service';

class UserRoleDto {
  @EmailField() email!: string;
  @RequiredEnum(['user', 'admin']) role!: 'user' | 'admin';
}
class VerifyUserDto {
  @EmailField() email!: string;
}

/** API.md §3.8 (community users, Phase 7e). */
@Controller('test/users')
export class UserControlController {
  constructor(private readonly prisma: PrismaService) {}

  /** The role reaches the access token with the next login or refresh. */
  @Post('role')
  async role(@Body() { email, role }: UserRoleDto) {
    return this.change(email, { role });
  }

  @Post('verify-email')
  async verify(@Body() { email }: VerifyUserDto) {
    return this.change(email, { emailVerifiedAt: new Date() });
  }

  private async change(email: string, data: { role?: 'user' | 'admin'; emailVerifiedAt?: Date }) {
    const { count } = await this.prisma.user.updateMany({ where: { email }, data });
    if (count === 0) throw new AppError('USER_NOT_FOUND');
    return { ok: true };
  }
}
