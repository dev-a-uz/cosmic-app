import { expect, test } from '@playwright/test';

// Playwright runs this file as a native Node ES module, which requires the JSON import attribute.
import en from '../src/locales/en.json' with { type: 'json' };
import ru from '../src/locales/ru.json' with { type: 'json' };

test('the home page loads, switches language, and remembers the choice', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText(en.home.heroLine2)).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await page.getByRole('button', { name: ru.language.ru }).click();
  await expect(page.getByText(ru.home.heroLine2)).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');

  await page.reload();
  await expect(page.getByText(ru.home.heroLine2)).toBeVisible();
});
