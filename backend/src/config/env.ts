import { z } from 'zod';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: z.string().min(1),
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
    COOKIE_SECURE: bool.default(false),
    MARKET_DATA_PROVIDER: z.enum(['binance', 'mock']).default('binance'),
    BINANCE_REST_BASE_URL: z.string().url().default('https://data-api.binance.vision'),
    BINANCE_WS_BASE_URL: z.string().min(1).default('wss://data-stream.binance.vision'),
    MOCK_AUTO_TICK: bool.default(false),
    CATALOG_PROVIDER: z.enum(['coingecko', 'mock']).default('coingecko'),
    COINGECKO_API_KEY: z.string().default(''),
    COINGECKO_BASE_URL: z.string().url().default('https://api.coingecko.com/api/v3'),
    COINGECKO_DAILY_CALL_BUDGET: z.coerce.number().int().min(0).default(300),
    DERIVATIVES_PROVIDER: z.enum(['binance-futures', 'mock']).default('binance-futures'),
    BINANCE_FUTURES_REST_BASE_URL: z.string().url().default('https://fapi.binance.com'),
    BINANCE_FUTURES_WS_BASE_URL: z.string().min(1).default('wss://fstream.binance.com'),
    SENTIMENT_PROVIDER: z.enum(['alternative-me', 'mock']).default('alternative-me'),
    AUTH_GOOGLE_PROVIDER: z.enum(['google', 'mock', 'off']).default('off'),
    GOOGLE_CLIENT_ID: z.string().default(''),
    GOOGLE_CLIENT_SECRET: z.string().default(''),
    GOOGLE_REDIRECT_URI: z.string().default(''),
    OAUTH_STATE_SECRET: z.string().default(''),
    EMAIL_PROVIDER: z.enum(['brevo', 'mock', 'off']).default('off'),
    BREVO_API_KEY: z.string().default(''),
    EMAIL_FROM: z.string().default(''),
    EMAIL_FROM_NAME: z.string().default('Crypto Alert'),
    APP_PUBLIC_URL: z.string().default('').transform((v) => v.trim().replace(/\/+$/, '')),
    EMAIL_DAILY_BUDGET: z.coerce.number().int().min(0).default(250),
    EMAIL_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(5),
    LLM_PROVIDER: z.enum(['gemini', 'mock', 'off']).default('off'),
    GEMINI_API_KEY: z.string().default('').transform((v) => v.trim()),
    GEMINI_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),
    GEMINI_EMBED_MODEL: z.string().min(1).default('gemini-embedding-001'),
    AI_BUDGET_NEWS_ENRICH: z.coerce.number().int().min(0).default(200),
    AI_BUDGET_COIN_TRANSLATE: z.coerce.number().int().min(0).default(0), // 0 = this task is switched off
    AI_BUDGET_MODERATE: z.coerce.number().int().min(0).default(100),
    AI_BUDGET_EMBED: z.coerce.number().int().min(0).default(500),
    AI_BUDGET_SEARCH: z.coerce.number().int().min(0).default(200),
    AI_BUDGET_NEWS_TRANSLATE: z.coerce.number().int().min(0).default(60),
    AI_BUDGET_ASSISTANT: z.coerce.number().int().min(0).default(120), // requests (model rounds) per UTC day, 7f
    AI_BUDGET_SCREENER_NL: z.coerce.number().int().min(0).default(40),
    AI_MIN_INTERVAL_MS: z.coerce.number().int().min(0).default(4500),
    AI_EMBED_MIN_INTERVAL_MS: z.coerce.number().int().min(0).default(1000),
    NEWS_PROVIDER: z.enum(['rss', 'mock']).default('rss'),
    NEWS_FULLTEXT: z.enum(['on', 'off', 'mock']).default('on'),
    JOBS_ENABLED: bool.default(true),
    ENABLE_TEST_ENDPOINTS: bool.default(false),
    LOGIN_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(10),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  /** Set by Railway for a deployment; `/health` shows its first 7 characters. */
  RAILWAY_GIT_COMMIT_SHA: z.string().optional(),
  /** `on`: the public demo account exists, is read-only and is reset at start-up and every day (API.md §3.1.3). */
  DEMO_ACCOUNT: z.enum(['off', 'on']).default('off'),
    SERVE_FRONTEND: bool.default(false),
    FRONTEND_DIST_PATH: z.string().default('../frontend/dist'),
    LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug']).default('info'),
    /** Community sample content (reviews/community-samples.decision.md): `load` / `remove` once at start-up, in the background. */
    COMMUNITY_SAMPLES: z.enum(['off', 'load', 'remove']).default('off'),
  })
  .refine((e) => !(e.NODE_ENV === 'production' && e.ENABLE_TEST_ENDPOINTS), {
    message: 'ENABLE_TEST_ENDPOINTS must not be true when NODE_ENV=production',
    path: ['ENABLE_TEST_ENDPOINTS'],
  })
  .refine((e) => e.AUTH_GOOGLE_PROVIDER === 'off' || e.OAUTH_STATE_SECRET.length >= 32, {
    message: 'OAUTH_STATE_SECRET must be at least 32 characters when AUTH_GOOGLE_PROVIDER is not off',
    path: ['OAUTH_STATE_SECRET'],
  })
  .refine((e) => !(e.NODE_ENV === 'production' && e.AUTH_GOOGLE_PROVIDER === 'mock'), {
    message: 'AUTH_GOOGLE_PROVIDER must not be mock when NODE_ENV=production',
    path: ['AUTH_GOOGLE_PROVIDER'],
  })
  .refine((e) => !(e.NODE_ENV === 'production' && e.EMAIL_PROVIDER === 'mock'), {
    message: 'EMAIL_PROVIDER must not be mock when NODE_ENV=production',
    path: ['EMAIL_PROVIDER'],
  })
  .refine((e) => !(e.NODE_ENV === 'production' && e.LLM_PROVIDER === 'mock'), {
    message: 'LLM_PROVIDER must not be mock when NODE_ENV=production',
    path: ['LLM_PROVIDER'],
  })
  .refine((e) => !(e.NODE_ENV === 'production' && e.NEWS_PROVIDER === 'mock'), {
    message: 'NEWS_PROVIDER must not be mock when NODE_ENV=production',
    path: ['NEWS_PROVIDER'],
  })
  .refine((e) => !(e.NODE_ENV === 'production' && e.NEWS_FULLTEXT === 'mock'), {
    message: 'NEWS_FULLTEXT must not be mock when NODE_ENV=production',
    path: ['NEWS_FULLTEXT'],
  });

export type Env = z.infer<typeof envSchema>;

/** Used by ConfigModule: fails fast at boot with the list of bad variables (never prints values). */
export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.') || '(env)'}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return parsed.data;
}

/** True when the test-support module may be mounted (API.md §3.8): the flag is on and every provider (incl. Google sign-in, account email, the LLM, the news feeds and the article pages) is a mock. */
export function testEndpointsEnabled(raw: Record<string, unknown>): boolean {
  return (
    raw.ENABLE_TEST_ENDPOINTS === 'true' &&
    raw.MARKET_DATA_PROVIDER === 'mock' &&
    raw.CATALOG_PROVIDER === 'mock' &&
    raw.DERIVATIVES_PROVIDER === 'mock' &&
    raw.SENTIMENT_PROVIDER === 'mock' &&
    raw.AUTH_GOOGLE_PROVIDER === 'mock' &&
    raw.EMAIL_PROVIDER === 'mock' &&
    raw.LLM_PROVIDER === 'mock' &&
    raw.NEWS_PROVIDER === 'mock' &&
    raw.NEWS_FULLTEXT === 'mock'
  );
}
