/** Canonical types copied from docs/API.md §1.1–§2. Do not rename fields. */
export type ErrorCode =
  | 'VALIDATION_ERROR' | 'UNAUTHENTICATED' | 'TOKEN_EXPIRED' | 'REFRESH_TOKEN_INVALID' | 'INVALID_CREDENTIALS'
  | 'WRONG_CURRENT_PASSWORD' | 'FORBIDDEN' | 'NOT_FOUND' | 'SYMBOL_NOT_FOUND' | 'ALERT_NOT_FOUND'
  | 'NOTIFICATION_NOT_FOUND' | 'NEWS_NOT_FOUND' | 'EMAIL_TAKEN' | 'WATCHLIST_LIMIT_REACHED' | 'ALERT_LIMIT_REACHED'
  | 'ALERT_CONDITION_ALREADY_MET' | 'RATE_LIMITED' | 'INTERNAL_ERROR' | 'MARKET_DATA_UNAVAILABLE' | 'SOURCE_UNAVAILABLE'
  | 'SUBSCRIPTION_LIMIT_REACHED' | 'EMAIL_TOKEN_INVALID' | 'EMAIL_ALREADY_VERIFIED' | 'EMAIL_UNAVAILABLE'
  | 'IDEA_NOT_FOUND' | 'MIND_NOT_FOUND' | 'COMMENT_NOT_FOUND' | 'USER_NOT_FOUND' | 'USERNAME_TAKEN' | 'EMAIL_NOT_VERIFIED' | 'CANNOT_FOLLOW_SELF' | 'IMAGE_INVALID';

export type FieldErrorCode =
  | 'REQUIRED' | 'INVALID_TYPE' | 'INVALID_EMAIL' | 'TOO_SHORT' | 'TOO_LONG' | 'PASSWORD_WEAK' | 'OUT_OF_RANGE'
  | 'TOO_MANY_DECIMALS' | 'INVALID_ENUM' | 'INVALID_SYMBOL_FORMAT' | 'INVALID_TIMEZONE' | 'UNKNOWN_FIELD' | 'INVALID_FORMAT' | 'RESERVED';

export type FieldError = { field: string; code: FieldErrorCode; params?: { min?: number; max?: number } };

export type ApiSuccess<T> = { success: true; data: T };
export type ApiErrorEnvelope = { success: false; error: { code: ErrorCode; details?: FieldError[] } };

export type Locale = 'vi' | 'en';
/** `system` follows the OS colour scheme (Phase 7c4). */
export type Theme = 'dark' | 'light' | 'system';
export type FontSize = 'sm' | 'md' | 'lg' | 'xl';
/** 1.234,56 / 1,234.56; null = follows the language. */
export type NumberFormat = 'comma_decimal' | 'dot_decimal';
export type DefaultInterval = '1m' | '15m' | '1h' | '4h' | '1d';
export type Role = 'user' | 'admin';

export type UserSettings = {
  locale: Locale;
  theme: Theme;
  timezone: string;
  fontSize: FontSize;
  reduceMotion: boolean;
  numberFormat: NumberFormat | null;
  defaultInterval: DefaultInterval;
};

export type UserMe = {
  id: number;
  email: string;
  /** `^[a-z0-9_]{3,20}$`, unique (Phase 7e). */
  username: string;
  displayName: string;
  bio: string | null;
  role: Role;
  createdAt: string;
  settings: UserSettings;
  /** false for Google-only accounts (Phase 7c2) */
  hasPassword: boolean;
  identities: 'google'[];
  /** Phase 7c3; true for Google-created and Google-linked users */
  emailVerified: boolean;
  /** Phase 8: the public demo account (read-only by default, reset daily). */
  isDemo: boolean;
};

/** `GET /auth/providers`: the Google button renders only when `google`; "Forgot password?" and the verification banner only when `email` (Phase 7c3). */
export type Providers = { google: boolean; email: boolean };

export type AuthResult = { accessToken: string; expiresIn: number; user: UserMe };
export type RefreshResult = { accessToken: string; expiresIn: number };

export type Interval = '1m' | '5m' | '15m' | '1h' | '4h' | '1d';
/** Klines endpoint and symbol technicals also accept weekly candles (SPEC §4). */
export type KlineInterval = Interval | '1w';

export type SymbolInfo = {
  symbol: string;
  baseAsset: string;
  quoteAsset: 'USDT';
  tickSize: number;
  pricePrecision: number;
};

export type Ticker = {
  symbol: string;
  lastPrice: number;
  openPrice: number;
  highPrice: number;
  lowPrice: number;
  priceChangePercent: number;
  volume: number;
  quoteVolume: number;
  eventTime: number;
};

export type Candle = {
  openTime: number;
  closeTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  quoteVolume: number;
  isClosed: boolean;
};

export type MarketStatus = 'connected' | 'reconnecting';

export type WatchlistItem = { symbol: string; createdAt: string };

export type AlertCondition = 'ABOVE' | 'BELOW';
export type AlertStatus = 'ACTIVE' | 'TRIGGERED';
export type CommunityNotificationType = 'COMMUNITY_COMMENT' | 'COMMUNITY_REPLY' | 'COMMUNITY_LIKE' | 'COMMUNITY_FOLLOW' | 'COMMUNITY_NEW_IDEA' | 'COMMUNITY_MODERATION';

export type Alert = {
  id: number;
  symbol: string;
  condition: AlertCondition;
  targetPrice: number;
  status: AlertStatus;
  triggeredPrice: number | null;
  createdAt: string;
  triggeredAt: string | null;
};

export type AlertTriggeredPayload = {
  alertId: number;
  symbol: string;
  condition: AlertCondition;
  targetPrice: number;
  triggeredPrice: number;
};

export type CommunityPayload = {
  actor?: Author;
  /** Absent for COMMUNITY_FOLLOW. `title` is absent for minds, and once the idea is not public any more. */
  target?: { type: 'idea' | 'mind'; id: number; title?: string; symbol: string; commentId?: number };
  excerpt?: string;
  status?: 'hidden' | 'removed';
};

type StoredNotification<T, P> = { id: number; type: T; payload: P; readAt: string | null; createdAt: string };
export type AlertNotification = StoredNotification<'ALERT_TRIGGERED', AlertTriggeredPayload>;
export type CommunityNotification = StoredNotification<CommunityNotificationType, CommunityPayload>;
export type Notification = AlertNotification | CommunityNotification;

export type NotificationList = { items: Notification[]; unreadCount: number };

/** `GET /health` (API.md §2 Health). */
export type Health = {
  status: 'ok' | 'degraded';
  db: 'up' | 'down';
  marketData: {
    provider: 'binance' | 'mock';
    connected: boolean;
    lastMessageAt: string | null;
    activeStreams: number;
  };
  sources: {
    catalog: SourceStatus & { callsToday: number; dailyBudget: number };
    derivatives: SourceStatus;
    sentiment: SourceStatus;
    email: { provider: 'brevo' | 'mock' | 'off'; status: 'ok' | 'unconfigured' | 'budget_exhausted' | 'unavailable'; callsToday: number; dailyBudget: number; lastErrorCode: string | null; lastSuccessAt: string | null };
    news: SourceStatus;
    llm: { provider: 'gemini' | 'mock' | 'off'; status: 'ok' | 'unconfigured' | 'budget_exhausted' | 'unavailable'; callsToday: number; dailyBudget: number; lastErrorCode: string | null; lastSuccessAt: string | null };
  };
  version: string;
  commit: string | null;
  time: string;
};

/** Phase 7b market-wide data types (API.md §2). */
export type SourceStatus = { provider: string; status: 'ok'|'starting'|'stale'|'unavailable'|'unconfigured'|'budget_exhausted'; lastSuccessAt: string|null; lastErrorCode: string|null };
export type GlobalMarket = { totalMarketCapUsd: number; marketCapChange24hPct: number; totalVolumeUsd: number; volumeChange24hPct: number|null /* vs snapshot 23–25 h old, else null */; btcDominance: number; ethDominance: number; stablecoinMarketCapUsd: number|null; stablecoinChange24hPct: number|null; updatedAt: string };
export type GlobalHistoryPoint = { t: number /* epoch ms */; totalMarketCapUsd: number; totalVolumeUsd: number; btcDominance: number; ethDominance: number; stablecoinMarketCapUsd: number|null };
// For coins with a Binance pair, priceUsd and change24hPct are filled from TickerStore at request time (§2.3); the frontend then overlays live ticks.
export type CatalogCoin = { id: string; symbol: string; name: string; rank: number|null; binanceSymbol: string|null; priceUsd: number|null; change24hPct: number|null; change7dPct: number|null; marketCapUsd: number|null; volume24hUsd: number|null; sparkline7d: number[]; categories: string[] };
export type TrendingCoin = { binanceSymbol: string; name: string; rank: number|null };
export type FearGreed = { current: { value: number; classification: FearGreedClass; day: string }; yesterday: number|null; lastWeek: number|null; history: { day: string; value: number }[] /* ascending */ };
export type FearGreedClass = 'EXTREME_FEAR'|'FEAR'|'NEUTRAL'|'GREED'|'EXTREME_GREED';
export type DerivativesSummary = { openInterestUsd: number|null; contractsTracked: number; avgFundingRate: number|null /* fraction per 8h, mean of tracked perps */; liquidations24h: { longUsd: number; shortUsd: number; sampled: true } | null; longShortRatio: { BTCUSDT: number|null; ETHUSDT: number|null }; updatedAt: string|null };
export type TechRating = 'STRONG_SELL'|'SELL'|'NEUTRAL'|'BUY'|'STRONG_BUY';
export type ScreenerRow = { symbol: string; baseAsset: string; name: string|null; coingeckoId: string|null; category: string|null; lastPrice: number; change24hPct: number; quoteVolume: number; marketCapUsd: number|null; fdvUsd: number|null; circulatingSupply: number|null; maxSupply: number|null; change7dPct: number|null; change30dPct: number|null; change1yPct: number|null; high52w: number|null; low52w: number|null; rsi14: number|null; sma50: number|null; sma200: number|null; techRating: TechRating|null; maRating: TechRating|null; oscRating: TechRating|null; fundingRate: number|null; openInterestUsd: number|null; liquidations24hUsd: number|null };


// ---- Phase 7c: symbol page (docs/API.md §3.13) ----
export type PairTicker = { symbol: string; quoteAsset: string; lastPrice: number; change24hPct: number; quoteVolume: number; quoteVolumeUsdt: number | null };
export type SymbolOverview = Ticker & {
  name: string | null; rank: number | null; category: string | null; marketCapUsd: number | null; fdvUsd: number | null; circulatingSupply: number | null; maxSupply: number | null;
  athUsd: number | null; athChangePct: number | null; high52w: number | null; low52w: number | null; openInterestUsd: number | null; fundingRate: number | null;
  nextFundingTime: number | null; hasMarketCapHistory: boolean; volumeTodayQuote: number | null; volumeAvg30dQuote: number | null;
};
export type SymbolProfile = {
  coingeckoId: string | null; homepageUrl: string | null; sourceCodeUrl: string | null; explorerUrl: string | null; whitepaperUrl: string | null;
  description: string | null; descriptionVi: string | null; descriptionViSource: 'coingecko' | 'ai' | null; hashingAlgorithm: string | null; genesisDate: string | null; updatedAt: string | null;
};
export type MarketCapPoint = { t: number; marketCapUsd: number };
export type MarketCapRange = '1M' | '3M' | '6M' | 'YTD' | '1Y';
export type TechAction = 'BUY' | 'NEUTRAL' | 'SELL';
export type TechGroup = { score: number | null; rating: TechRating | null; buy: number; neutral: number; sell: number; items: { name: string; params: string; value: number | null; action: TechAction | null }[] };
export type TechnicalsInterval = '1h' | '4h' | '1d' | '1w';
export type Technicals = { interval: TechnicalsInterval; summary: TechGroup; movingAverages: TechGroup; oscillators: TechGroup; computedAt: number };
export type SeasonalYear = { year: number; months: (number | null)[]; partialMonth: number | null };
export type Seasonals = { years: SeasonalYear[]; average: (number | null)[]; positiveShare: (number | null)[] };
export type SeriesPoint = { t: number; value: number };
export type LiquidationPoint = { t: number; longUsd: number; shortUsd: number };
export type SymbolDerivatives = {
  hasPerp: boolean; openInterestUsd: number | null; oiChange30dPct: number | null; fundingRate: number | null; nextFundingTime: number | null;
  oiHistory: SeriesPoint[]; fundingHistory: SeriesPoint[]; longShortHistory: SeriesPoint[]; liquidations24hHourly: LiquidationPoint[]; liquidations7dDaily: LiquidationPoint[];
};

// ---- Phase 7d: news (docs/API.md §3.14) ----
export type NewsSentiment = 'positive' | 'neutral' | 'negative';
/** The AI fields (titleVi, summaryVi, summaryEn, sentiment) are null and coins is [] until the article was enriched. */
export type NewsItem = {
  id: number; source: string; sourceName: string; url: string; title: string; titleVi: string | null; summaryVi: string | null; summaryEn: string | null;
  sentiment: NewsSentiment | null; coins: { symbol: string; name: string }[]; publishedAt: string;
};
export type NewsListItem = NewsItem & { sourceSummary: string };
export type NewsList = { items: NewsListItem[]; nextCursor: string | null; searchMode: 'none' | 'keyword' | 'semantic' };
export type NewsArticle = NewsListItem & {
  contentStatus: 'pending' | 'ok' | 'unavailable' | 'failed';
  /** Sanitized by our server, set only with `contentStatus: 'ok'`. */
  contentHtml: string | null;
  /** The stored Vietnamese translation of exactly `contentHtml` (sanitized the same way), else null. */
  contentHtmlVi: string | null;
  /** The translate button may be shown (full text, AI and its budget on). */
  translatable: boolean;
  /** 3–5 per language when the AI read the full text, else empty. */
  keyPoints: { vi: string[]; en: string[] };
  related: NewsItem[];
};
export type NewsSource = { id: string; name: string };

// ---- Phase 7e: community (docs/API.md §3.15). Every text is plain text and is rendered as text. ----
export type Author = { username: string; displayName: string };
export type ProfileCard = Author & { bio: string | null };
/** `joinedAt` = "2026-12" (month precision). Never contains an email, an id or a role. */
export type PublicProfile = ProfileCard & { joinedAt: string; followers: number; following: number; ideas: number; minds: number; followedByMe: boolean };
/** Others than the author and admins only ever receive `published`. */
export type PostStatus = 'published' | 'hidden' | 'removed';
export type IdeaDirection = 'long' | 'short' | 'neutral';
export type ChartState = {
  v: 1; symbol: string; interval: KlineInterval; chartType: 'candles' | 'bars' | 'line' | 'area';
  indicators: { ma: { period: number; enabled: boolean }[]; rsi: boolean; macd: boolean; volume: boolean };
  /** Unix seconds of the visible range. */
  range: { from: number; to: number };
};
export type IdeaCard = { id: number; symbol: string; interval: KlineInterval; direction: IdeaDirection; title: string; author: Author; likeCount: number; commentCount: number; status: PostStatus; createdAt: string; editedAt: string | null };
export type Idea = IdeaCard & { body: string; chartState: ChartState; likedByMe: boolean; canEdit: boolean };
export type Page<T> = { items: T[]; nextCursor: string | null };
export type Mind = { id: number; symbol: string; body: string; author: Author; likeCount: number; commentCount: number; likedByMe: boolean; canEdit: boolean; status: PostStatus; createdAt: string; editedAt: string | null };
/** `author` and `body` are null when this viewer may not read it (deleted, hidden or removed, kept in place for its replies). */
export type Comment = { id: number; parentId: number | null; author: Author | null; body: string | null; status: PostStatus | 'deleted'; canEdit: boolean; createdAt: string; editedAt: string | null };
export type CommentThread = Comment & { replies: Comment[] };
export type VoteSide = 'bull' | 'bear';
export type TargetType = 'idea' | 'mind' | 'comment';
export type ReportReason = 'spam' | 'scam' | 'abuse' | 'sexual' | 'other';
export type ModerationCategory = 'spam' | 'scam' | 'hate' | 'harassment' | 'sexual' | 'violence' | 'personal_data' | 'illegal' | 'other';
/** `GET /admin/moderation` */
export type ModerationItem = {
  targetType: TargetType;
  id: number;
  status: PostStatus;
  hiddenBy: 'ai' | 'reports' | 'admin' | null;
  author: Author;
  title: string | null;
  body: string;
  /** The page of a comment. */
  parent: { type: 'idea' | 'mind'; id: number } | null;
  modStatus: 'pending' | 'allow' | 'review' | 'block' | 'skipped';
  categories: ModerationCategory[];
  /** Only reports without a decision. */
  reports: { count: number; reasons: { reason: ReportReason; count: number }[]; notes: string[] };
  createdAt: string;
};
/** `GET /community/search` */
export type CommunitySearch = { ideas: IdeaCard[]; users: ProfileCard[] };
export type Votes = { day: string; bull: number; bear: number; myVote: VoteSide | null };

/** Phase 7f (API.md §2, §3.12, §3.16): filters use exactly the URL values of /screener (`cat` is never set by text). */
export type ScreenerFilters = { cap?: string; ch24?: string; ch7d?: string; price?: string; vol?: string; rsi?: string; funding?: string; near?: string; rating?: TechRating[] };
/** `POST /screener/parse` */
export type ScreenerQuery = { filters: ScreenerFilters; sort: string; dir: 'asc' | 'desc'; unmatched: string[]; cached: boolean };
export type ScreenRow = { symbol: string; name: string | null; lastPrice: number; change24hPct: number; marketCapUsd: number | null; quoteVolume: number; rsi14: number | null };
export type AlertDraftAction = { type: 'alert'; symbol: string; condition: AlertCondition; targetPrice: number; priceAtDraft: number; status: 'pending' | 'created' | 'dismissed'; alertId: number | null };
export type ScreenAction = { type: 'screen'; filters: ScreenerFilters; sort: string; dir: 'asc' | 'desc'; total: number; rows: ScreenRow[] };
export type AssistantToolCall = { name: string; args: Record<string, unknown>; ok: boolean; code: string | null };
export type AssistantMessage = {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  toolCalls: AssistantToolCall[];
  citations: { n: number; news: NewsItem | null }[];
  action: AlertDraftAction | ScreenAction | null;
  dataAt: string | null;
  createdAt: string;
};
export type ConversationCard = { id: number; title: string; updatedAt: string };
export type Conversation = { id: number; title: string; messages: AssistantMessage[] };
export type AssistantStatus = { enabled: boolean; remainingToday: number };
/** `POST /assistant/messages` → 201 */
export type SendResult = { conversation: ConversationCard; userMessage: AssistantMessage; assistantMessage: AssistantMessage };
