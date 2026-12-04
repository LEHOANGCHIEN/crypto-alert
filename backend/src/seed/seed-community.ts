import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Prisma, PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { sha256 } from '../common/sha256';
import type { ChartInterval, ChartState } from '../modules/community/chart-state';
import { readImageInfo } from '../modules/community/image-info';
import { contentHash } from '../modules/community/text';
import { freeUsername } from '../modules/users/username';
import { DEMO_PASSWORD } from './seed-demo';

const ASSETS = join(__dirname, '../../prisma/seed-assets');
const MINUTE = 60_000;
const INTERVAL_MS: Record<ChartInterval, number> = { '1m': MINUTE, '5m': 5 * MINUTE, '15m': 15 * MINUTE, '1h': 60 * MINUTE, '4h': 240 * MINUTE, '1d': 1440 * MINUTE, '1w': 10_080 * MINUTE };
/** Candles in the visible range of a snapshot. */
const CANDLES = 120;

const PEOPLE = [
  { key: 'lan', displayName: 'Lan Phạm', bio: 'Giao dịch theo xu hướng, khung 4 giờ và ngày. Chia sẻ để học hỏi.' },
  { key: 'huy', displayName: 'Quang Huy', bio: 'Phân tích kỹ thuật ETH và các altcoin lớn.' },
  { key: 'tri', displayName: 'Minh Trí', bio: null },
] as const;
type Who = (typeof PEOPLE)[number]['key'];
export const COMMUNITY_EMAILS = PEOPLE.map((p) => `${p.key}.demo@example.com`);

type SeedComment = { by: Who; body: string; replies?: { by: Who; body: string }[] };
type SeedIdea = {
  by: Who; image: string; symbol: string; interval: ChartInterval; chartType: ChartState['chartType']; rsi: boolean; direction: 'LONG' | 'SHORT' | 'NEUTRAL';
  minutesAgo: number; title: string; body: string; likes: Who[]; comments?: SeedComment[];
}; // prettier-ignore

const IDEAS: SeedIdea[] = [
  {
    by: 'lan', image: 'btc-4h', symbol: 'BTCUSDT', interval: '4h', chartType: 'candles', rsi: true, direction: 'LONG', minutesAgo: 25, likes: ['huy', 'tri'],
    title: 'BTC giữ vững vùng hỗ trợ, chờ phá vỡ kháng cự ngắn hạn',
    body: 'Trên khung 4 giờ, giá nằm trên đường trung bình MA 25 và tiếp tục tạo các đáy cao dần. Khối lượng giảm trong nhịp điều chỉnh cho thấy lực bán không còn mạnh.\n\nKịch bản chính: giá đóng nến trên vùng kháng cự gần nhất kèm khối lượng tăng, khi đó mục tiêu là vùng đỉnh trước.\nKịch bản ngược lại: nếu giá đóng nến dưới MA 99 thì nhận định này sai và tôi sẽ đứng ngoài.\n\nĐọc thêm về RSI: https://www.investopedia.com/terms/r/rsi.asp\nĐây là quan điểm cá nhân, không phải lời khuyên đầu tư.',
    comments: [
      { by: 'huy', body: 'Vùng hỗ trợ này đã được kiểm tra ba lần rồi, mình cũng nghiêng về kịch bản tăng.', replies: [{ by: 'lan', body: 'Đúng vậy, nhưng vẫn cần khối lượng xác nhận nhé.' }] },
      { by: 'tri', body: 'Cảm ơn bạn đã chia sẻ! Bạn đặt điểm cắt lỗ ở đâu?' },
    ],
  },
  {
    by: 'huy', image: 'eth-1h', symbol: 'ETHUSDT', interval: '1h', chartType: 'candles', rsi: false, direction: 'SHORT', minutesAgo: 130, likes: ['lan'],
    title: 'ETH suy yếu dần sau ba lần không vượt được đỉnh cũ',
    body: 'Khung 1 giờ cho thấy ba lần giá chạm vùng đỉnh cũ đều bị bán xuống, lần sau yếu hơn lần trước. Đường MA 7 đã cắt xuống dưới MA 25.\n\nTôi chờ giá hồi lại MA 25 rồi mới đánh giá tiếp. Nếu giá đóng nến trên đỉnh cũ thì nhận định này không còn đúng.',
    comments: [{ by: 'tri', body: 'Mình thấy ETH/BTC cũng đang yếu, khá hợp với nhận định này.' }],
  },
  {
    by: 'tri', image: 'sol-1d', symbol: 'SOLUSDT', interval: '1d', chartType: 'area', rsi: false, direction: 'NEUTRAL', minutesAgo: 400, likes: [],
    title: 'SOL đi ngang: ưu tiên quan sát thay vì vào lệnh',
    body: 'Trên khung ngày, SOL dao động trong một vùng hẹp và chưa có hướng rõ ràng. Khối lượng thấp hơn trung bình nhiều phiên liên tiếp.\n\nTôi chỉ quan tâm trở lại khi giá đóng nến ngày ra khỏi vùng đi ngang này, theo bất kỳ hướng nào.',
  },
  {
    by: 'lan', image: 'bnb-15m', symbol: 'BNBUSDT', interval: '15m', chartType: 'bars', rsi: false, direction: 'LONG', minutesAgo: 900, likes: ['tri'],
    title: 'BNB tạo đáy sau cao hơn đáy trước trên khung 15 phút',
    body: 'Trên khung 15 phút, mỗi nhịp giảm đều dừng ở mức cao hơn nhịp trước, trong khi các nhịp tăng có khối lượng tốt hơn. Đây là dấu hiệu tích cực trong ngắn hạn.\n\nKhung nhỏ nhiễu nhiều nên tôi chỉ theo dõi trong ngày và không giữ nhận định này sang ngày hôm sau.',
  },
  {
    by: 'huy', image: 'btc-1d', symbol: 'BTCUSDT', interval: '1d', chartType: 'line', rsi: true, direction: 'NEUTRAL', minutesAgo: 1500, likes: [],
    title: 'Nhìn lại BTC trên khung ngày: RSI trung tính, xu hướng chưa rõ ràng và cần thêm xác nhận từ khối lượng',
    body: 'RSI trên khung ngày quanh mức 50, nghĩa là bên mua và bên bán đang cân bằng. Các đường trung bình cũng đi sát nhau nên chưa cho tín hiệu rõ.\n\nTôi ghi lại biểu đồ này để so sánh sau vài tuần. Nếu bạn có góc nhìn khác, hãy để lại bình luận.',
  },
  {
    by: 'tri', image: 'btc-1h', symbol: 'BTCUSDT', interval: '1h', chartType: 'candles', rsi: false, direction: 'SHORT', minutesAgo: 2600, likes: ['lan', 'huy'],
    title: 'BTC có thể kiểm tra lại đáy ngắn hạn',
    body: 'Sau nhịp tăng nhanh, giá trên khung 1 giờ bắt đầu tạo đỉnh thấp dần và khối lượng mua giảm. Khả năng giá quay lại kiểm tra đáy ngắn hạn là khá cao.\n\nNhận định này sai nếu giá vượt lại đỉnh gần nhất với khối lượng lớn.',
  },
]; // prettier-ignore

const MINDS: { by: Who; symbol: string; minutesAgo: number; body: string; likes: Who[]; comments?: SeedComment[] }[] = [
  { by: 'huy', symbol: 'BTCUSDT', minutesAgo: 12, likes: [], body: 'Biến động BTC giảm dần cả tuần nay, thường sau đó sẽ có một nhịp mạnh.' },
  {
    by: 'lan', symbol: 'BTCUSDT', minutesAgo: 95, likes: ['huy'],
    body: 'Nến ngày đóng trên MA 25 là một tín hiệu tốt, nhưng chưa đủ.\nAi theo dõi thêm dữ liệu phái sinh thì xem giúp mình funding nhé.',
    comments: [{ by: 'tri', body: 'Funding đang gần 0, khá cân bằng.' }],
  },
  { by: 'huy', symbol: 'ETHUSDT', minutesAgo: 310, likes: ['lan', 'tri'], body: 'ETH/BTC vẫn yếu. Mình giữ tỷ trọng thấp tới khi có tín hiệu rõ hơn.' },
  { by: 'tri', symbol: 'SOLUSDT', minutesAgo: 1600, likes: [], body: 'SOL hôm nay khối lượng thấp, có vẻ mọi người đang chờ tin.' },
]; // prettier-ignore
const FOLLOWS: [Who, Who][] = [['huy', 'lan'], ['tri', 'lan'], ['lan', 'huy']]; // prettier-ignore
const VOTES: [Who, 'BULL' | 'BEAR'][] = [['lan', 'BULL'], ['huy', 'BULL'], ['tri', 'BEAR']]; // prettier-ignore

/** Sample people and posts belong on a developer's machine only: never on Railway, also not from a local shell with its database URL. */
export function isLocalDatabase(url: string | undefined): boolean {
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url ?? '').hostname);
  } catch {
    return false;
  }
}

/**
 * Community of a local database (DATABASE.md §6): 3 people who can log in with the demo password, ideas with snapshots of the mock
 * chart, minds, comments, likes, follows and votes. Created once; `false` = it was there already and nothing was changed.
 */
export async function seedCommunity(prisma: PrismaClient): Promise<boolean> {
  if ((await prisma.user.count({ where: { email: { in: COMMUNITY_EMAILS } } })) > 0) return false;
  const passwordHash = await argon2.hash(DEMO_PASSWORD, { type: argon2.argon2id });
  const now = Date.now();
  const at = (minutesAgo: number) => new Date(now - minutesAgo * MINUTE);

  await prisma.$transaction(
    async (tx) => {
      const ids = {} as Record<Who, number>;
      for (const [i, { key, displayName, bio }] of PEOPLE.entries()) {
        const data = { email: COMMUNITY_EMAILS[i]!, username: await freeUsername(tx, displayName), displayName, bio, passwordHash, emailVerifiedAt: at(0), createdAt: at((90 + i) * 1440), settings: { create: {} } };
        ids[key] = (await tx.user.create({ data, select: { id: true } })).id;
      }
      // Written here, so there is nothing for the AI or an admin to judge.
      const post = (by: Who, text: { title?: string; body: string }, minutesAgo: number) => ({ authorId: ids[by], ...text, contentHash: contentHash(text), reviewedAt: at(0), createdAt: at(minutesAgo) });
      const likes = (who: Who[], minutesAgo: number) => ({ likeCount: who.length, likes: { create: who.map((w, i) => ({ userId: ids[w], createdAt: at(minutesAgo * (0.8 - 0.2 * i)) })) } });

      const addComments = async (on: { ideaId: number } | { mindId: number }, comments: SeedComment[], minutesAgo: number): Promise<void> => {
        let left = minutesAgo;
        const create = (by: Who, body: string, parentId: number | null) => {
          left *= 0.7; // each one later than the one before
          return tx.comment.create({ data: { ...post(by, { body }, left), ...on, parentId }, select: { id: true } });
        };
        for (const c of comments) {
          const { id } = await create(c.by, c.body, null);
          for (const r of c.replies ?? []) await create(r.by, r.body, id);
        }
      };
      const countComments = (comments: SeedComment[] = []) => comments.reduce((n, c) => n + 1 + (c.replies?.length ?? 0), 0);

      for (const i of IDEAS) {
        const bytes = readFileSync(join(ASSETS, `${i.image}.webp`));
        const info = readImageInfo(bytes);
        if (!info) throw new Error(`seed asset ${i.image}.webp is not a usable image`);
        const to = Math.floor(at(i.minutesAgo).getTime() / 1000);
        const chartState: ChartState = {
          v: 1, symbol: i.symbol, interval: i.interval, chartType: i.chartType,
          indicators: { ma: [{ period: 7, enabled: true }, { period: 25, enabled: true }, { period: 99, enabled: true }], rsi: i.rsi, macd: false, volume: true },
          range: { from: to - (CANDLES * INTERVAL_MS[i.interval]) / 1000, to },
        }; // prettier-ignore
        const { id } = await tx.idea.create({
          data: {
            ...post(i.by, { title: i.title, body: i.body }, i.minutesAgo), title: i.title, symbol: i.symbol, interval: i.interval, direction: i.direction, chartState: chartState as unknown as Prisma.InputJsonObject,
            ...likes(i.likes, i.minutesAgo), commentCount: countComments(i.comments),
            image: { create: { ...info, bytes: new Uint8Array(bytes), sha256: sha256(bytes) } },
          }, // prettier-ignore
          select: { id: true },
        });
        await addComments({ ideaId: id }, i.comments ?? [], i.minutesAgo);
      }
      for (const m of MINDS) {
        const { id } = await tx.mind.create({ data: { ...post(m.by, { body: m.body }, m.minutesAgo), symbol: m.symbol, ...likes(m.likes, m.minutesAgo), commentCount: countComments(m.comments) }, select: { id: true } });
        await addComments({ mindId: id }, m.comments ?? [], m.minutesAgo);
      }
      await tx.follow.createMany({ data: FOLLOWS.map(([a, b]) => ({ followerId: ids[a], followeeId: ids[b] })) });
      const day = new Date(new Date(now).toISOString().slice(0, 10));
      await tx.communityVote.createMany({ data: VOTES.map(([who, side]) => ({ userId: ids[who], symbol: 'BTCUSDT', day, side })) });
    },
    { timeout: 20_000 },
  );
  return true;
}
