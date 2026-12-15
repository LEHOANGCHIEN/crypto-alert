import { testEndpointsEnabled, validateEnv } from './env';

const base = { DATABASE_URL: 'postgresql://app:app@localhost:5432/x', JWT_ACCESS_SECRET: 'a'.repeat(32) };

describe('env validation', () => {
  it('applies defaults', () => {
    const e = validateEnv(base);
    expect(e.PORT).toBe(3000);
    expect(e.MARKET_DATA_PROVIDER).toBe('binance');
    expect(e.ENABLE_TEST_ENDPOINTS).toBe(false);
  });
  it('fails fast on a missing required variable and names it without printing values', () => {
    expect(() => validateEnv({ JWT_ACCESS_SECRET: 'a'.repeat(32) })).toThrow(/DATABASE_URL/);
  });
  it('rejects a short JWT secret', () => {
    expect(() => validateEnv({ ...base, JWT_ACCESS_SECRET: 'short' })).toThrow(/JWT_ACCESS_SECRET/);
  });
  it('refuses production with test endpoints enabled', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'production', ENABLE_TEST_ENDPOINTS: 'true', MARKET_DATA_PROVIDER: 'mock' })).toThrow(/ENABLE_TEST_ENDPOINTS/);
  });
  it('test endpoints need the flag and every provider to be a mock', () => {
    const mocks = { MARKET_DATA_PROVIDER: 'mock', CATALOG_PROVIDER: 'mock', DERIVATIVES_PROVIDER: 'mock', SENTIMENT_PROVIDER: 'mock', AUTH_GOOGLE_PROVIDER: 'mock', EMAIL_PROVIDER: 'mock', LLM_PROVIDER: 'mock', NEWS_PROVIDER: 'mock', NEWS_FULLTEXT: 'mock' };
    expect(testEndpointsEnabled({ ENABLE_TEST_ENDPOINTS: 'true', ...mocks })).toBe(true);
    expect(testEndpointsEnabled({ ENABLE_TEST_ENDPOINTS: 'true', ...mocks, MARKET_DATA_PROVIDER: 'binance' })).toBe(false);
    expect(testEndpointsEnabled({ ENABLE_TEST_ENDPOINTS: 'false', ...mocks })).toBe(false);
    // a single real source (here: the catalog default) keeps the test routes off
    expect(testEndpointsEnabled({ ENABLE_TEST_ENDPOINTS: 'true', MARKET_DATA_PROVIDER: 'mock' })).toBe(false);
    for (const k of ['CATALOG_PROVIDER', 'DERIVATIVES_PROVIDER', 'SENTIMENT_PROVIDER', 'AUTH_GOOGLE_PROVIDER', 'EMAIL_PROVIDER', 'LLM_PROVIDER', 'NEWS_PROVIDER', 'NEWS_FULLTEXT']) {
      expect(testEndpointsEnabled({ ENABLE_TEST_ENDPOINTS: 'true', ...mocks, [k]: 'real' })).toBe(false);
    }
    // Google sign-in: `google` and `off` both keep the test routes off (the mock is required)
    expect(testEndpointsEnabled({ ENABLE_TEST_ENDPOINTS: 'true', ...mocks, AUTH_GOOGLE_PROVIDER: 'google' })).toBe(false);
    expect(testEndpointsEnabled({ ENABLE_TEST_ENDPOINTS: 'true', ...mocks, AUTH_GOOGLE_PROVIDER: 'off' })).toBe(false);
  });
  it('Google sign-in is off by default and needs a long state secret otherwise', () => {
    const e = validateEnv(base);
    expect(e.AUTH_GOOGLE_PROVIDER).toBe('off');
    expect(e.GOOGLE_CLIENT_ID).toBe('');
    expect(e.OAUTH_STATE_SECRET).toBe('');
    expect(() => validateEnv({ ...base, AUTH_GOOGLE_PROVIDER: 'mock' })).toThrow(/OAUTH_STATE_SECRET/);
    expect(() => validateEnv({ ...base, AUTH_GOOGLE_PROVIDER: 'google', OAUTH_STATE_SECRET: 'short' })).toThrow(/OAUTH_STATE_SECRET/);
    expect(validateEnv({ ...base, AUTH_GOOGLE_PROVIDER: 'mock', OAUTH_STATE_SECRET: 's'.repeat(32) }).AUTH_GOOGLE_PROVIDER).toBe('mock');
  });
  it('google with empty client id / secret / redirect still boots (the provider then behaves as off)', () => {
    const e = validateEnv({ ...base, AUTH_GOOGLE_PROVIDER: 'google', OAUTH_STATE_SECRET: 's'.repeat(32) });
    expect(e.AUTH_GOOGLE_PROVIDER).toBe('google');
    expect(e.GOOGLE_CLIENT_SECRET).toBe('');
  });
  it('refuses the mock Google provider in production and never prints secret values', () => {
    const secret = 'x'.repeat(40);
    let message = '';
    try {
      validateEnv({ ...base, NODE_ENV: 'production', AUTH_GOOGLE_PROVIDER: 'mock', OAUTH_STATE_SECRET: secret });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toMatch(/AUTH_GOOGLE_PROVIDER/);
    expect(message).not.toContain(secret);
    expect(validateEnv({ ...base, NODE_ENV: 'production', AUTH_GOOGLE_PROVIDER: 'google', OAUTH_STATE_SECRET: secret }).AUTH_GOOGLE_PROVIDER).toBe('google');
  });
  it('7b source variables have safe defaults (no key, jobs on)', () => {
    const e = validateEnv(base);
    expect(e.CATALOG_PROVIDER).toBe('coingecko');
    expect(e.COINGECKO_API_KEY).toBe('');
    expect(e.COINGECKO_DAILY_CALL_BUDGET).toBe(300);
    expect(e.DERIVATIVES_PROVIDER).toBe('binance-futures');
    expect(e.SENTIMENT_PROVIDER).toBe('alternative-me');
    expect(e.JOBS_ENABLED).toBe(true);
  });

  it('account email is off by default with safe defaults; mock is refused in production; brevo/off keep test routes off', () => {
    const e = validateEnv(base);
    expect(e.EMAIL_PROVIDER).toBe('off');
    expect(e.EMAIL_FROM_NAME).toBe('Crypto Alert');
    expect(e.EMAIL_DAILY_BUDGET).toBe(250);
    expect(e.EMAIL_RATE_LIMIT_PER_MINUTE).toBe(5);
    expect(validateEnv({ ...base, APP_PUBLIC_URL: 'http://localhost:5173/' }).APP_PUBLIC_URL).toBe('http://localhost:5173');
    expect(() => validateEnv({ ...base, NODE_ENV: 'production', EMAIL_PROVIDER: 'mock' })).toThrow(/EMAIL_PROVIDER/);
    expect(validateEnv({ ...base, NODE_ENV: 'production', EMAIL_PROVIDER: 'brevo' }).EMAIL_PROVIDER).toBe('brevo');
    const mocks = { ENABLE_TEST_ENDPOINTS: 'true', MARKET_DATA_PROVIDER: 'mock', CATALOG_PROVIDER: 'mock', DERIVATIVES_PROVIDER: 'mock', SENTIMENT_PROVIDER: 'mock', AUTH_GOOGLE_PROVIDER: 'mock', LLM_PROVIDER: 'mock', NEWS_PROVIDER: 'mock', NEWS_FULLTEXT: 'mock' };
    expect(testEndpointsEnabled({ ...mocks, EMAIL_PROVIDER: 'mock' })).toBe(true);
    expect(testEndpointsEnabled({ ...mocks, EMAIL_PROVIDER: 'brevo' })).toBe(false);
    expect(testEndpointsEnabled({ ...mocks, EMAIL_PROVIDER: 'off' })).toBe(false);
    expect(testEndpointsEnabled(mocks)).toBe(false);
  });
  it('never prints the Brevo key when the environment is invalid', () => {
    const key = 'xkeysib-' + 'k'.repeat(40);
    let message = '';
    try {
      validateEnv({ ...base, NODE_ENV: 'production', EMAIL_PROVIDER: 'mock', BREVO_API_KEY: key });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toMatch(/EMAIL_PROVIDER/);
    expect(message).not.toContain(key);
  });

  it('AI is off by default with the documented budgets; the mocks are refused in production', () => {
    const e = validateEnv(base);
    expect(e).toMatchObject({
      LLM_PROVIDER: 'off',
      GEMINI_API_KEY: '',
      GEMINI_MODEL: 'gemini-3.5-flash-lite',
      GEMINI_EMBED_MODEL: 'gemini-embedding-001',
      AI_BUDGET_NEWS_ENRICH: 200,
      AI_BUDGET_COIN_TRANSLATE: 0,
      AI_BUDGET_MODERATE: 100,
      AI_BUDGET_EMBED: 500,
      AI_BUDGET_SEARCH: 200,
      AI_BUDGET_ASSISTANT: 120,
      AI_BUDGET_SCREENER_NL: 40,
      AI_MIN_INTERVAL_MS: 4500,
      AI_EMBED_MIN_INTERVAL_MS: 1000,
      NEWS_PROVIDER: 'rss',
      NEWS_FULLTEXT: 'on',
    });
    expect(() => validateEnv({ ...base, NODE_ENV: 'production', LLM_PROVIDER: 'mock' })).toThrow(/LLM_PROVIDER/);
    expect(() => validateEnv({ ...base, NODE_ENV: 'production', NEWS_PROVIDER: 'mock' })).toThrow(/NEWS_PROVIDER/);
    expect(() => validateEnv({ ...base, NODE_ENV: 'production', NEWS_FULLTEXT: 'mock' })).toThrow(/NEWS_FULLTEXT/);
    expect(validateEnv({ ...base, NODE_ENV: 'production', LLM_PROVIDER: 'gemini' }).LLM_PROVIDER).toBe('gemini');
  });
  it('never prints the Gemini key when the environment is invalid', () => {
    const key = 'test-key-'.repeat(4);
    let message = '';
    try {
      validateEnv({ ...base, NODE_ENV: 'production', LLM_PROVIDER: 'mock', GEMINI_API_KEY: key });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toMatch(/LLM_PROVIDER/);
    expect(message).not.toContain(key);
  });
});
