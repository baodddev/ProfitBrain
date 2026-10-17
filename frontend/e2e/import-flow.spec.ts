import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { collectCspViolations, login } from './login.ts';

test('đăng nhập, nhập dữ liệu và xem tổng quan', async ({ page }) => {
  const csp = collectCspViolations(page);
  await login(page, '/datasets');

  await page.getByRole('button', { name: 'Tạo dataset' }).click();
  await page.getByLabel('Tên dataset').fill(`E2E ${Date.now()}`);
  await page.getByRole('button', { name: 'Tạo', exact: true }).click();
  await page.waitForURL(/\/datasets\/[0-9a-f-]{36}$/);
  const datasetId = page.url().split('/').pop()!;

  await page
    .getByLabel('Chọn file')
    .setInputFiles(fileURLToPath(new URL('./sample-sales.csv', import.meta.url)));
  await page.waitForURL(/\/versions\/[0-9a-f-]{36}$/);
  // Tiêu đề cột trùng nhãn trường chuẩn → server tự gợi ý ghép cột, chỉ cần xác nhận.
  await page.getByRole('button', { name: 'Xác nhận và nhập dữ liệu' }).click({ timeout: 60_000 });
  await expect(page.getByText('Đã nhập 30 dòng')).toBeVisible({ timeout: 60_000 });

  await page.goto(`/dashboard?dataset=${datasetId}`);
  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible();
  await expect(page.getByText('Doanh thu', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Chưa có dữ liệu để phân tích')).toHaveCount(0);

  // Token chỉ nằm trong bộ nhớ (thiết kế 10.3): storage chỉ được giữ state PKCE.
  const stored = await page.evaluate(() =>
    [localStorage, sessionStorage].flatMap((s) => Object.keys(s).flatMap((k) => [k, s.getItem(k) ?? ''])),
  );
  for (const value of stored) {
    expect(value).not.toMatch(/access_token|refresh_token|id_token/);
    expect(value).not.toMatch(/eyJ[\w-]+\.[\w-]+\./);
  }

  expect(csp).toEqual([]);
});
