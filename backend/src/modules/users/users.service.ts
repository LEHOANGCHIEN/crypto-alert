import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { PrismaService } from '../../prisma/prisma.service';
import { settingsSelect, toUserMe, userPublicSelect } from './user-select';
import type { UpdateSettingsDto } from './dto/users.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /** A count with a filter, so the hash is never selected into the public user shape. */
  private async hasPassword(id: number): Promise<boolean> {
    return (await this.prisma.user.count({ where: { id, passwordHash: { not: null } } })) > 0;
  }

  async me(id: number) {
    const user = await this.prisma.user.findUnique({ where: { id }, select: userPublicSelect });
    if (!user) throw new AppError('UNAUTHENTICATED');
    return toUserMe(user, await this.hasPassword(id));
  }

  async updateProfile(id: number, displayName: string) {
    await this.me(id);
    const user = await this.prisma.user.update({ where: { id }, data: { displayName }, select: userPublicSelect });
    return toUserMe(user, await this.hasPassword(id));
  }

  async updateSettings(id: number, dto: UpdateSettingsDto) {
    // `null` is a value only for numberFormat ("follow the language"); `false` is a real value for reduceMotion.
    const data = {
      ...(dto.locale && { locale: dto.locale }),
      ...(dto.theme && { theme: dto.theme }),
      ...(dto.timezone && { timezone: dto.timezone }),
      ...(dto.fontSize && { fontSize: dto.fontSize }),
      ...(typeof dto.reduceMotion === 'boolean' && { reduceMotion: dto.reduceMotion }),
      ...(dto.numberFormat !== undefined && { numberFormat: dto.numberFormat }),
      ...(dto.defaultInterval && { defaultInterval: dto.defaultInterval }),
    };
    if (Object.keys(data).length === 0) throw new AppError('VALIDATION_ERROR', [{ field: 'settings', code: 'REQUIRED' }]);
    await this.me(id);
    const s = await this.prisma.userSettings.upsert({
      where: { userId: id },
      update: data,
      create: { userId: id, ...data },
      select: settingsSelect,
    });
    return s;
  }
}
