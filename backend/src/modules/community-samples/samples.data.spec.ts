import 'reflect-metadata';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { flattenValidationErrors } from '../../common/validation';
import { parseChartState } from '../community/chart-state';
import { CreateCommentDto, CreateMindDto } from '../community/dto/community.dto';
import { CreateIdeaDto } from '../community/dto/ideas.dto';
import { readImageInfo } from '../community/image-info';
import { cleanLine, cleanText } from '../community/text';
import { usernameBase } from '../users/username';
import { samplesDir } from './community-samples.service';
import { IDEA_DISCLAIMER, SAMPLE_BIO_SUFFIX, SAMPLE_FOLLOWS, SAMPLE_IDEAS, SAMPLE_MINDS, SAMPLE_USERS, SAMPLE_VOTES, SPREAD_HOURS, type SampleComment } from './samples.data';

const errors = (cls: new () => object, plain: object) => flattenValidationErrors(validateSync(plainToInstance(cls, plain), { stopAtFirstError: true }));
const allComments = (list: { comments?: SampleComment[] }[]) => list.flatMap((x) => (x.comments ?? []).flatMap((c) => [c.body, ...(c.replies ?? []).map((r) => r.body)]));
const texts = [...SAMPLE_IDEAS.flatMap((i) => [i.title, i.body]), ...SAMPLE_MINDS.map((m) => m.body), ...allComments(SAMPLE_IDEAS), ...allComments(SAMPLE_MINDS), ...SAMPLE_USERS.map((u) => u.bio)];
const dir = samplesDir();
const charts = (JSON.parse(readFileSync(join(dir, 'charts.json'), 'utf8')) as { charts: Record<string, unknown> }).charts;

describe('community samples (decision §2)', () => {
  it('has the counts of the decision', () => {
    expect(SAMPLE_USERS).toHaveLength(5);
    expect(SAMPLE_IDEAS).toHaveLength(8);
    expect(SAMPLE_MINDS).toHaveLength(14);
    expect(allComments(SAMPLE_IDEAS).length + allComments(SAMPLE_MINDS).length).toBe(20);
    expect([...SAMPLE_IDEAS, ...SAMPLE_MINDS].flatMap((x) => x.comments ?? []).flatMap((c) => c.replies ?? [])).toHaveLength(5);
    expect(SAMPLE_IDEAS.filter((i) => i.body === '')).toHaveLength(2);
    expect(new Set(SAMPLE_IDEAS.map((i) => i.symbol))).toEqual(new Set(['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT']));
    expect(new Set(SAMPLE_IDEAS.map((i) => i.interval))).toEqual(new Set(['1h', '4h', '1d']));
    expect(new Set(SAMPLE_IDEAS.map((i) => i.direction))).toEqual(new Set(['LONG', 'SHORT', 'NEUTRAL']));
    expect(new Set(SAMPLE_VOTES.map(([, s]) => s))).toEqual(new Set(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']));
  });

  it('every idea passes the server rules: title 20–90, body ending with the disclaimer when there is one', () => {
    for (const i of SAMPLE_IDEAS) {
      expect(errors(CreateIdeaDto, { symbol: i.symbol, interval: i.interval, direction: i.direction.toLowerCase(), title: i.title, body: i.body, chartState: {} })).toEqual([]);
      expect(cleanLine(i.title)).toBe(i.title);
      expect(cleanText(i.body)).toBe(i.body);
      expect(i.title.length).toBeGreaterThanOrEqual(20);
      expect(i.title.length).toBeLessThanOrEqual(90);
      if (i.body) {
        expect(i.body.endsWith(`\n\n${IDEA_DISCLAIMER}`)).toBe(true);
        const paragraphs = i.body.split('\n\n').length - 1; // without the disclaimer line
        expect(paragraphs).toBeGreaterThanOrEqual(2);
        expect(paragraphs).toBeLessThanOrEqual(6);
      }
    }
  });

  it('every mind and comment passes the server rules', () => {
    for (const m of SAMPLE_MINDS) expect(errors(CreateMindDto, { symbol: m.symbol, body: m.body })).toEqual([]);
    for (const body of [...allComments(SAMPLE_IDEAS), ...allComments(SAMPLE_MINDS)]) expect(errors(CreateCommentDto, { body })).toEqual([]);
    for (const t of texts) expect(cleanText(t)).toBe(t);
  });

  it('community rules: no links, emails, phone numbers, handles or advice words', () => {
    for (const t of texts) {
      expect(t).not.toMatch(/https?:\/\/|www\.|@|\d{8,}|\bmua ngay\b|\bbán ngay\b|chắc chắn|đảm bảo|x\d+ lần/i);
    }
  });

  it('people: invented names, honest bios, usernames from the name, likes and follows between them only', () => {
    for (const u of SAMPLE_USERS) {
      expect(`${u.bio}${SAMPLE_BIO_SUFFIX}`.length).toBeLessThanOrEqual(160);
      expect(usernameBase(u.displayName)).toMatch(/^[a-z0-9_]{3,16}$/);
      expect(['Lan Phạm', 'Quang Huy', 'Minh Trí']).not.toContain(u.displayName);
    }
    const keys = SAMPLE_USERS.map((u) => u.key);
    for (const x of [...SAMPLE_IDEAS, ...SAMPLE_MINDS]) {
      expect(x.likes.length).toBeLessThanOrEqual(6);
      expect(x.likes).not.toContain(x.by);
      expect(new Set(x.likes).size).toBe(x.likes.length);
      expect(x.hoursAgo).toBeLessThan(SPREAD_HOURS);
    }
    for (const [a, b] of SAMPLE_FOLLOWS) expect(keys.includes(a) && keys.includes(b) && a !== b).toBe(true);
    expect(new Set(SAMPLE_FOLLOWS.map((f) => f.join())).size).toBe(SAMPLE_FOLLOWS.length);
  });

  it('snapshots: real WebP files ≤ 200 KB that pass the image checks, with a valid chart state of the same pair and interval', () => {
    for (const i of SAMPLE_IDEAS) {
      const file = join(dir, `${i.file}.webp`);
      expect(statSync(file).size).toBeLessThanOrEqual(200 * 1024);
      expect(readImageInfo(readFileSync(file))).toMatchObject({ mime: 'image/webp' });
      expect(parseChartState(charts[i.file], i.symbol, i.interval)).not.toBeNull();
    }
  });
});
