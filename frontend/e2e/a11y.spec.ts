import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectCspViolations, login } from './login.ts';

const PAGES = [
  '/dashboard',
  '/datasets',
  '/analysis',
  '/reports',
  '/kpi-targets',
  '/admin/users',
  '/admin/roles',
  '/admin/audit',
];

test('các trang chính không có lỗi a11y nghiêm trọng (axe, WCAG 2 A/AA)', async ({ page }) => {
  const csp = collectCspViolations(page);
  await login(page);
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
  for (const path of PAGES) {
    await test.step(path, async () => {
      await nav.locator(`a[href="${path}"]`).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      const serious = violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => `${v.id}: ${v.help} → ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
      expect(serious, path).toEqual([]);
    });
  }
  expect(csp).toEqual([]);
});

test('focus quay lại nút mở sau khi đóng dialog bằng Esc', async ({ page }) => {
  await login(page, '/admin/users');
  const invite = page.getByRole('button', { name: 'Mời thành viên' });
  await invite.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Mời thành viên' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(invite).toBeFocused();
});
