import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * Design-gate screenshots (not part of `npm run check`): `npx playwright test -c preview.config.ts` with PREVIEW_DIR set to the
 * folder for the images. Same server and settings as the tests (mock market, mock LLM).
 */
export default defineConfig({ ...base, testDir: './scripts/preview', timeout: 300_000 });
