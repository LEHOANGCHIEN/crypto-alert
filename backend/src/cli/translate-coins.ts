/**
 * One-off backfill of the Vietnamese coin descriptions: `npm run ai:translate-coins -w backend -- --limit 20`.
 * Same service, budget and throttle as the job `ai-coin-translate`; starts no web server, market stream or job; prints only counts.
 */
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { validateEnv, type Env } from '../config/env';
import { createLlmProvider } from '../modules/ai/ai.module';
import { AiService } from '../modules/ai/ai.service';
import { CoinTranslationService } from '../modules/ai/coin-translation.service';
import { PrismaCallCounterStore } from '../modules/sources/call-counter.store';
import { TestResetRegistry } from '../modules/sources/test-reset.registry';
import { PrismaService } from '../prisma/prisma.service';

/** `--limit <n>`, 1–60 (the default daily budget). */
export function parseLimit(argv: string[]): number | null {
  const i = argv.indexOf('--limit');
  const raw = i >= 0 ? argv[i + 1] : undefined;
  if (raw === undefined || !/^\d{1,2}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= 60 ? n : null;
}

async function main(): Promise<number> {
  const limit = parseLimit(process.argv.slice(2));
  if (limit === null) {
    console.error('Usage: npm run ai:translate-coins -w backend -- --limit <1-60>');
    return 1;
  }
  const env = validateEnv(process.env);
  const config = { get: (key: keyof Env) => env[key] } as unknown as ConfigService<Env, true>;
  const prisma = new PrismaService();
  try {
    const ai = new AiService(createLlmProvider(config), config, new PrismaCallCounterStore(prisma), new TestResetRegistry());
    if (!ai.isEnabled()) {
      console.error('AI is off (LLM_PROVIDER / GEMINI_API_KEY): nothing to do');
      return 1;
    }
    if (!ai.isEnabled('llm:coin-translate')) {
      console.error('AI_BUDGET_COIN_TRANSLATE is 0: the translation is switched off');
      return 1;
    }
    const r = await new CoinTranslationService(prisma, ai).run(limit);
    console.log(`translated ${r.translated} · failed ${r.failed} · stopped by ${r.stoppedBy ?? '-'}`);
    return 0;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  Logger.overrideLogger(['warn', 'error']);
  main().then(
    (code) => process.exit(code),
    (e: Error) => {
      console.error(e.message);
      process.exit(1);
    },
  );
}
