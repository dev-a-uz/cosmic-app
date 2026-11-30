/**
 * Stage 4 acceptance, end to end (spec section 9): search "Betelgeuse", fly to it, open its data,
 * then measure its distance to Rigel — on desktop and on a phone (Playwright's Pixel 7 project).
 *
 * CI has neither the 120 MB database nor a backend, so the API answers come from fixtures recorded
 * from the real API on 2026-11-29 (e2e/fixtures), and the star file is a tiny one built here with
 * the real positions and magnitudes of the Sun, Betelgeuse and Rigel.
 */
import { expect, type Page, test } from '@playwright/test';

import { FLAG_PROPER_NAME, FLAG_SUN, buildStarFile } from '../src/map/starfile';
import distanceBetelgeuseRigel from './fixtures/distance-betelgeuse-rigel.json' with { type: 'json' };
import distanceSunBetelgeuse from './fixtures/distance-sun-betelgeuse.json' with { type: 'json' };
import objectBetelgeuse from './fixtures/object-betelgeuse.json' with { type: 'json' };
import objectRigel from './fixtures/object-rigel.json' with { type: 'json' };
import searchBetelgeuse from './fixtures/search-betelgeuse.json' with { type: 'json' };
import searchRigel from './fixtures/search-rigel.json' with { type: 'json' };

const STARS = buildStarFile([
  { xyz: [0, 0, 0], appMag: -26.7, absMag: 4.85, bv: 0.656, flags: FLAG_SUN },
  {
    xyz: [3.1893, 151.3642, 19.6821],
    appMag: 0.45,
    absMag: -5.4688,
    bv: 1.5,
    flags: FLAG_PROPER_NAME,
  },
  {
    xyz: [51.6011, 256.7097, -37.74],
    appMag: 0.18,
    absMag: -6.9325,
    bv: -0.03,
    flags: FLAG_PROPER_NAME,
  },
]);
const IDS = ['star:sol', 'star:hip:27989', 'star:hip:24436'];
const LABELS = [
  [0, 'Sun'],
  [1, 'Betelgeuse'],
  [2, 'Rigel'],
];

async function mockData(page: Page) {
  await page.route('**/data/stars.bin', (route) =>
    route.fulfill({ body: Buffer.from(STARS), contentType: 'application/octet-stream' }),
  );
  await page.route('**/data/stars-ids.json', (route) => route.fulfill({ json: IDS }));
  await page.route('**/data/stars-labels.json', (route) => route.fulfill({ json: LABELS }));
  await page.route('**/data/names-localized.json', (route) =>
    route.fulfill({
      json: [{ id: 'star:hip:27989', ru: 'Бетельгейзе', uz: 'Betelgeyze', index: 1 }],
    }),
  );
  await page.route('**/api/health', (route) =>
    route.fulfill({ json: { status: 'ok', version: 'test' } }),
  );
  await page.route('**/api/search?*', (route) => {
    const q = new URL(route.request().url()).searchParams.get('q')?.toLowerCase() ?? '';
    route.fulfill({
      json: q.startsWith('rig') ? searchRigel : q.startsWith('bet') ? searchBetelgeuse : [],
    });
  });
  await page.route('**/api/objects/*', (route) => {
    const url = route.request().url();
    route.fulfill({ json: url.endsWith('24436') ? objectRigel : objectBetelgeuse });
  });
  await page.route('**/api/distance?*', (route) => {
    const a = new URL(route.request().url()).searchParams.get('a');
    route.fulfill({ json: a === 'star:sol' ? distanceSunBetelgeuse : distanceBetelgeuseRigel });
  });
}

test('search Betelgeuse, open its data, measure the distance to Rigel', async ({ page }) => {
  await mockData(page);
  await page.goto('/');
  const search = page.getByRole('combobox');

  await search.click();
  await search.fill('Betelgeuse');
  await expect(page.getByRole('option', { name: /Betelgeuse/ })).toBeVisible();
  await search.press('Enter');

  const panel = page.getByRole('article');
  await expect(panel.getByRole('heading', { name: 'Betelgeuse' })).toBeVisible();
  await expect(panel.getByText(/≈ 500 ± 70 ly/)).toBeVisible();
  await expect(panel.getByText('M2Ib')).toBeVisible();
  await expect(panel.getByText('unknown').first()).toBeVisible(); // mass: unknown, never 0

  await panel.getByRole('button', { name: 'Measure distance from here' }).click();
  await search.click();
  await search.fill('Rigel');
  await expect(page.getByRole('option', { name: /Rigel/ })).toBeVisible();
  await search.press('Enter');

  const distance = page.getByRole('region', { name: 'Distance' });
  await expect(distance.getByText('Rigel')).toBeVisible();
  await expect(distance.getByText(/≈ 420 \+100 \/ −80 ly/)).toBeVisible();
  await expect(distance.getByText(/Light takes 420 years/)).toBeVisible();
  await expect(distance.getByRole('button', { name: 'Show both on map' })).toBeVisible();
});

test('the source of a number can be revealed', async ({ page }) => {
  await mockData(page);
  await page.goto('/');
  const search = page.getByRole('combobox');
  await search.click();
  await search.fill('Betelgeuse');
  await expect(page.getByRole('option', { name: /Betelgeuse/ })).toBeVisible();
  await search.press('Enter');
  const panel = page.getByRole('article');
  await panel.getByRole('button', { name: 'Show source' }).first().click();
  await expect(panel.getByText('Source: hipparcos_2007')).toBeVisible();
});

test('a slow star download shows a loading message, then the map', async ({ page }) => {
  await mockData(page);
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/data/stars.bin', async (route) => {
    await released; // hold the download until we've checked the message
    await route.fulfill({ body: Buffer.from(STARS), contentType: 'application/octet-stream' });
  });
  await page.goto('/');
  await expect(
    page.getByRole('status').filter({ hasText: 'Loading 120,000 stars…' }),
  ).toBeVisible();
  release();
  await expect(page.getByText('Loading 120,000 stars…')).toBeHidden();
});

test('stand on Betelgeuse, hide the banner, go back to the map', async ({ page }) => {
  await mockData(page);
  await page.goto('/#/sky-from?id=star:hip:27989');
  await expect(page.getByRole('heading', { name: "You're standing on Betelgeuse" })).toBeVisible();
  await page.getByRole('button', { name: 'Hide' }).click();
  await expect(page.getByRole('button', { name: 'Where am I? · Betelgeuse' })).toBeVisible();
  await page.getByRole('button', { name: 'Where am I? · Betelgeuse' }).click();
  await page.getByRole('button', { name: /Back to the map/ }).click();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole('heading', { name: /standing on/ })).toBeHidden();
});

test('star names follow the interface language', async ({ page }) => {
  await mockData(page);
  await page.addInitScript(() => localStorage.setItem('cosmic-app.language', 'ru'));
  await page.goto('/#/sky-from?id=star:hip:27989');
  await expect(page.getByRole('heading', { name: /Бетельгейзе/ })).toBeVisible();
  await page.getByRole('button', { name: 'Oʻzbekcha' }).click();
  await expect(page.getByRole('heading', { name: /Betelgeyze/ })).toBeVisible();
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('heading', { name: /Betelgeuse/ })).toBeVisible();
});
