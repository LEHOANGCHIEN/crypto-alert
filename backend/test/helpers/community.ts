import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { contentHash } from '../../src/modules/community/text';
import { PrismaService } from '../../src/prisma/prisma.service';
import { chartState } from './chart-state';
import { pngImage } from './images';

export type TestUser = { id: number; username: string; auth: { Authorization: string } };

/** `addUser('Bob')` → a verified account `bob` with a token, without the cost of hashing a password. */
export async function addUser(app: INestApplication, name: string, over: { role?: 'user' | 'admin'; verified?: boolean } = {}): Promise<TestUser> {
  const role = over.role ?? 'user';
  const username = name.toLowerCase();
  const { id } = await app.get(PrismaService).user.create({ data: { email: `${username}@example.com`, username, displayName: name, role, emailVerifiedAt: over.verified === false ? null : new Date(), settings: { create: {} } } });
  return { id, username, auth: { Authorization: `Bearer ${await app.get(JwtService).signAsync({ sub: id, role })}` } };
}

export const BODY = 'Giá đang tích lũy quanh vùng hỗ trợ, khối lượng giảm dần và RSI phân kỳ dương trên khung 4 giờ. Tôi chờ phá vỡ kháng cự.';
export const ideaData = (over: Record<string, unknown> = {}) => ({ symbol: 'BTCUSDT', interval: '4h', direction: 'long', title: 'BTC sắp phá vỡ kháng cự', body: BODY, chartState: chartState(), ...over });

export const postIdea = (app: INestApplication, user: TestUser | null, data: unknown = ideaData(), image: Buffer | null = pngImage(800, 600), type = 'image/png') => {
  const req = request(app.getHttpServer()).post('/api/v1/ideas').set(user?.auth ?? {}).field('data', typeof data === 'string' ? data : JSON.stringify(data));
  return image ? req.attach('image', image, { filename: 'chart.png', contentType: type }) : req;
};

type Over = { symbol?: string; title?: string; body?: string; createdAt?: Date; status?: 'PUBLISHED' | 'HIDDEN' | 'REMOVED' | 'DELETED' };
/** Rows straight into the database: past dates, other states, no rate limit. */
export const addIdea = (app: INestApplication, author: TestUser, over: Over = {}) => {
  const texts = { title: over.title ?? 'An idea about the chart', body: over.body ?? BODY };
  return app.get(PrismaService).idea.create({ data: { authorId: author.id, symbol: 'BTCUSDT', interval: '4h', direction: 'NEUTRAL', chartState: chartState(), contentHash: contentHash(texts), ...over, ...texts } });
};
export const addMind = (app: INestApplication, author: TestUser, over: Omit<Over, 'title'> = {}) => {
  const body = over.body ?? 'A short thought';
  return app.get(PrismaService).mind.create({ data: { authorId: author.id, symbol: 'BTCUSDT', contentHash: contentHash({ body }), ...over, body } });
};
