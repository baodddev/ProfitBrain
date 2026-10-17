import { expect, test } from '@playwright/test';
import { collectCspViolations, login } from './login.ts';

// Chứng minh bộ dò CSP mà các spec khác dựa vào thực sự bắt được vi phạm (nếu không, "csp == []" luôn đúng).
test('bộ dò CSP bắt được một request bị connect-src chặn', async ({ page }) => {
  const csp = collectCspViolations(page);
  await login(page);
  await page.evaluate(() => fetch('https://example.com/').catch(() => undefined));
  await expect.poll(() => csp.length).toBeGreaterThan(0);
});
