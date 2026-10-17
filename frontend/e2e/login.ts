import { expect, type Page } from '@playwright/test';
import { adminEmail, adminPassword } from './env.ts';

const APP = 'http://localhost:5173';

/** Mở app → bị chuyển sang trang login của Identity → đăng nhập → quay về app (Auth Code + PKCE). */
export async function login(page: Page, path = '/') {
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
  const email = page.getByLabel('Email');
  await page.goto(path);
  // Chưa có cookie Identity → form login; đã có (đăng nhập ở test trước trong cùng context) → về thẳng app.
  await expect(email.or(nav)).toBeVisible({ timeout: 30_000 });
  if (await email.isVisible()) {
    await email.fill(adminEmail);
    await page.getByLabel('Mật khẩu').fill(adminPassword());
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
  }
  await expect(nav).toBeVisible({ timeout: 30_000 });
}

/** Ghi lại lỗi CSP trên trang của app (Chrome in "Refused to …" / "Content Security Policy" ra console). */
export function collectCspViolations(page: Page): string[] {
  const violations: string[] = [];
  page.on('console', (msg) => {
    const onApp = page.url().startsWith(APP); // trang login của Identity có CSP riêng, không tính
    if (onApp && msg.type() === 'error' && /Content Security Policy|Refused to/i.test(msg.text()))
      violations.push(msg.text());
  });
  return violations;
}
