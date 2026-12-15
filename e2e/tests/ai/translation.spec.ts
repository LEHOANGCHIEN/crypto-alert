import { test, expect } from '@playwright/test';
import { aiCalls, setAiBudget, setProfileDescription } from '../../helpers/ai';
import { setLanguage } from '../../helpers/lang';
import { api, runJob } from '../../helpers/markets';
import { resetApp } from '../../helpers/reset';

test.beforeEach(async ({ request }) => resetApp(request));

test('AC-AI-02 coin description translated once', async ({ page, request }) => {
  const description = page.getByTestId('coin-description');
  const label = page.getByTestId('profile-description-lang');
  const english = (await api<{ description: string }>(request, '/symbols/ETHUSDT/profile')).description;
  expect(english).toContain('Ethereum is a global, open-source platform');

  // Before the job: the English text with its label (project info and FAQ).
  await page.goto('/symbols/ETHUSDT');
  await expect(description).toContainText('Ethereum is a global, open-source platform');
  await expect(label).toHaveText('Mô tả gốc bằng tiếng Anh');

  // After the job (switched off by default, so the test gives it a budget): the stored translation with the automatic-translation label; the page itself calls nothing.
  await setAiBudget(request, 'llm:coin-translate', 60);
  await runJob(request, 'ai-coin-translate');
  expect((await aiCalls(request)).counts).toEqual({ 'news-enrich': 0, 'coin-translate': 1, moderate: 0, 'news-translate': 0, assistant: 0, 'screener-nl': 0, embed: 0 });
  for (let i = 0; i < 10; i++) {
    await page.reload();
    await expect(description).toContainText('[vi] Ethereum is a global, open-source platform');
    await expect(label).toHaveText('Bản dịch tự động');
  }
  await page.getByTestId('faq-q-what').click();
  await expect(page.getByTestId('faq-a-what')).toContainText('[vi] Ethereum');
  await expect(page.getByTestId('faq-description-lang')).toHaveText('Bản dịch tự động');
  expect((await aiCalls(request)).counts['coin-translate']).toBe(1);

  // A new English text: back to the English label until the job runs again.
  await setProfileDescription(request, 'ethereum', 'Ethereum changed its description to version 2.');
  await page.reload();
  await expect(description).toHaveText('Ethereum changed its description to version 2.');
  await expect(label).toHaveText('Mô tả gốc bằng tiếng Anh');
  await runJob(request, 'ai-coin-translate');
  await page.reload();
  await expect(description).toHaveText('[vi] Ethereum changed its description to version 2.');
  await expect(label).toHaveText('Bản dịch tự động');

  // Only ETH was ever sent: exactly its two English texts, never the coin that has CoinGecko's Vietnamese text.
  const { counts, payloads } = await aiCalls(request);
  expect(counts['coin-translate']).toBe(2);
  expect(payloads.map((p) => JSON.parse(p.input) as { text: string })).toEqual([{ text: english }, { text: 'Ethereum changed its description to version 2.' }]);
  await page.goto('/symbols/BTCUSDT');
  await expect(description).toContainText('Bitcoin là đồng tiền điện tử thành công đầu tiên');
  await expect(label).toHaveCount(0);

  // English UI: the English text without a label.
  await page.goto('/symbols/ETHUSDT');
  await expect(label).toHaveText('Bản dịch tự động');
  await setLanguage(page, 'en');
  await expect(description).toHaveText('Ethereum changed its description to version 2.');
  await expect(label).toHaveCount(0);
});
