/**
 * Stage 5 pages, end to end: the comparison view (a shared link) and "Why is the night sky dark?".
 * API answers are fixtures recorded from the real API on 2026-11-30.
 */
import { expect, test } from '@playwright/test';

import compareFixture from './fixtures/compare-earth-jupiter-sun-betelgeuse.json' with { type: 'json' };
import objectBetelgeuse from './fixtures/object-betelgeuse.json' with { type: 'json' };
import objectEarth from './fixtures/object-planet-sol-earth.json' with { type: 'json' };
import objectJupiter from './fixtures/object-planet-sol-jupiter.json' with { type: 'json' };
import objectSun from './fixtures/object-star-sol.json' with { type: 'json' };

const OBJECTS: Record<string, unknown> = {
  'planet:sol:earth': objectEarth,
  'planet:sol:jupiter': objectJupiter,
  'star:sol': objectSun,
  'star:hip:27989': objectBetelgeuse,
};

test.beforeEach(async ({ page }) => {
  await page.route('**/data/**', (route) => route.fulfill({ status: 404 })); // pages don't need the map
  await page.route('**/api/health', (route) =>
    route.fulfill({ json: { status: 'ok', version: 'test' } }),
  );
  await page.route('**/api/compare?*', (route) => route.fulfill({ json: compareFixture }));
  await page.route('**/api/objects/*', (route) => {
    const id = decodeURIComponent(route.request().url().split('/objects/')[1]!);
    route.fulfill({ json: OBJECTS[id] });
  });
});

test('a shared comparison link shows the table, to-scale sizes and temperatures', async ({
  page,
}) => {
  await page.goto('/#/compare?ids=planet:sol:earth,planet:sol:jupiter,star:sol,star:hip:27989');
  const table = page.getByRole('table');
  await expect(table.getByRole('columnheader', { name: /Betelgeuse/ })).toBeVisible();
  await expect(table.getByText('764 R☉ · 532,000,000 km')).toBeVisible(); // literature radius
  await expect(table.getByText('In the Solar System').first()).toBeVisible(); // not "unknown"
  await expect(page.getByRole('img', { name: 'Sizes, to scale' })).toBeVisible();
  await page.getByRole('button', { name: 'Fit Earth' }).click();
  await expect(page.getByRole('button', { name: 'Fit Earth' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('heading', { name: 'Temperatures' })).toBeVisible();
});

test('the Olbers page: infinite and eternal is bright, our universe is dark', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /Why is the night sky dark/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Why is the night sky dark?', level: 2 }),
  ).toBeVisible();
  await expect(page.getByText(/Sky brightness: 100% of a star/)).toBeVisible();
  await page.getByRole('button', { name: /Our universe/ }).click();
  await expect(page.getByText(/Sky brightness: [0-9.]+% of a star/)).not.toHaveText(/100%/);
  await expect(page.getByRole('heading', { name: 'The answer' })).toBeVisible();
});
