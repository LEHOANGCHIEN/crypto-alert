// Runs before the app module is imported (jest setupFiles).
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.DATABASE_URL?.includes('_test')
  ? process.env.DATABASE_URL
  : (process.env.TEST_DATABASE_URL ?? 'postgresql://app:app@localhost:5432/crypto_alert_test');
process.env.JWT_ACCESS_SECRET = 'integration test only - not a real secret!!';
process.env.MARKET_DATA_PROVIDER = 'mock';
process.env.ENABLE_TEST_ENDPOINTS = 'true';
process.env.SERVE_FRONTEND = 'false';
process.env.LOG_LEVEL = 'error';
process.env.JWT_ACCESS_TTL_SECONDS = '5';
process.env.LOGIN_RATE_LIMIT_PER_MINUTE = '5';
process.env.CATALOG_PROVIDER = 'mock';
process.env.DERIVATIVES_PROVIDER = 'mock';
process.env.SENTIMENT_PROVIDER = 'mock';
process.env.JOBS_ENABLED = 'false';
process.env.AUTH_GOOGLE_PROVIDER = 'mock';
process.env.OAUTH_STATE_SECRET = 'integration test only - fake oauth state secret';
process.env.EMAIL_PROVIDER = 'mock';
process.env.APP_PUBLIC_URL = 'http://app.test';
process.env.EMAIL_RATE_LIMIT_PER_MINUTE = '5';
process.env.EMAIL_DAILY_BUDGET = '250';
process.env.LLM_PROVIDER = 'mock';
process.env.NEWS_PROVIDER = 'mock';
process.env.NEWS_FULLTEXT = 'mock';
process.env.GEMINI_API_KEY = ''; // a real key of the local .env never reaches a test
process.env.AI_MIN_INTERVAL_MS = '0';
process.env.AI_EMBED_MIN_INTERVAL_MS = '0';
