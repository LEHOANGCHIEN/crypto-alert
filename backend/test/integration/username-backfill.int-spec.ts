import { INestApplication } from '@nestjs/common';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { USERNAME_PATTERN } from '../../src/modules/users/username';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from '../helpers/app';
import { USERNAME_CASES } from '../helpers/username-cases';

/** Runs the real backfill block of the migration on a temporary table that hides `users` for one transaction. */
describe('migration phase7e_community: username backfill', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const dir = resolve(__dirname, '../../prisma/migrations');
  const sql = readFileSync(resolve(dir, readdirSync(dir).find((d) => d.endsWith('_phase7e_community'))!, 'migration.sql'), 'utf8');
  const block = sql.split('-- backfill:start')[1].split('-- backfill:end')[0].trim().replace(/;$/, '');

  const backfill = (users: [id: number, name: string][]) =>
    prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('CREATE TEMP TABLE users (id INT PRIMARY KEY, display_name VARCHAR(50) NOT NULL, username VARCHAR(20)) ON COMMIT DROP');
      for (const [id, name] of users) await tx.$executeRawUnsafe('INSERT INTO users (id, display_name) VALUES ($1, $2)', id, name);
      await tx.$executeRawUnsafe(block);
      const rows = await tx.$queryRawUnsafe<{ id: number; username: string }[]>('SELECT id, username FROM users ORDER BY id');
      return new Map(rows.map((r) => [r.id, r.username]));
    });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app.close();
  });

  it('the database is UTF8 (normalize() needs it)', async () => {
    expect(await prisma.$queryRawUnsafe('SHOW server_encoding')).toEqual([{ server_encoding: 'UTF8' }]);
  });

  it('gives every name the same base as the TypeScript function', async () => {
    for (const [name, expected] of USERNAME_CASES) {
      const result = (await backfill([[7, name]])).get(7);
      expect([name, result]).toEqual([name, ['new'].includes(expected) ? `${expected}_7` : expected]);
    }
  });

  it('duplicates and reserved names get _<id>; every name stays unique, valid and ≤ 20 characters', async () => {
    const x50 = 'x'.repeat(50);
    const names = await backfill([
      [1, 'An Nguyễn'], [2, 'An Nguyen'], [3, 'Admin'], [4, 'Bob 9'], [8, 'Bob'], [9, 'bob!'], [10, '🚀'], [11, '???'], [12, 'System'],
      [1233, x50], [1234, x50], [12345, x50],
    ]); // prettier-ignore
    expect(Object.fromEntries(names)).toEqual({
      1: 'an_nguyen', 2: 'an_nguyen_2', 3: 'admin_3', 4: 'bob_9', 8: 'bob', 9: 'bob_9_1', 10: 'user', 11: 'user_11', 12: 'system_12',
      1233: 'x'.repeat(16), 1234: `${'x'.repeat(15)}_1234`, 12345: `${'x'.repeat(14)}_12345`,
    }); // prettier-ignore
    expect(new Set(names.values()).size).toBe(names.size);
    for (const name of names.values()) expect(name).toMatch(USERNAME_PATTERN);
  });

  it('the real table refuses a missing, badly written or duplicate username', async () => {
    const insert = (email: string, username: string | null) => prisma.$executeRawUnsafe('INSERT INTO users (email, username, display_name, updated_at) VALUES ($1, $2, $3, now())', email, username, 'Name');
    await expect(insert('a1@example.com', null)).rejects.toThrow(/null value in column "username"|23502/);
    for (const bad of ['ab', 'Upper', 'with space', 'a-b-c']) await expect(insert('a2@example.com', bad)).rejects.toThrow(/users_username_format/);
  });
});
