import { expect, test, type Page } from '@playwright/test';

/** Click a grid of points over the canvas until one lands on a building and the details panel opens. */
async function clickABuilding(page: Page): Promise<void> {
  const canvas = page.getByRole('application', { name: /isometric city/i });
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas has no box');
  const panel = page.getByRole('complementary');
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 12; col++) {
      const x = box.x + box.width * (0.25 + (col / 11) * 0.5);
      const y = box.y + box.height * (0.25 + (row / 11) * 0.5);
      await page.mouse.click(x, y);
      if (await panel.isVisible()) return;
    }
  }
  throw new Error('no building found under the grid');
}

test('sample city: land, load, inspect a building, take a screenshot', async ({ page }) => {
  // Offline from GitHub on purpose: the bundled snapshots must carry the whole flow.
  const apiCalls: string[] = [];
  await page.route('https://api.github.com/**', (route) => {
    apiCalls.push(route.request().url());
    return route.abort();
  });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/every repo/i);

  await page.getByRole('button', { name: /poteto/i }).click();
  await expect(page).toHaveURL(/user=poteto/);
  await expect(page.getByRole('heading', { level: 1, name: /poteto/i })).toBeVisible();

  // The canvas is there, and every building is mirrored as a button in the hidden list.
  await expect(page.getByRole('application', { name: /isometric city/i })).toBeVisible();
  const listed = page.getByRole('navigation', { name: /repositor/i }).getByRole('button');
  await expect(listed.first()).toBeAttached();
  const count = await listed.count();
  expect(count).toBeGreaterThan(3);

  // A real click on the canvas opens the details panel.
  await clickABuilding(page);
  const panel = page.getByRole('complementary');
  await expect(panel.getByRole('heading', { level: 2 })).toBeVisible();
  await expect(panel.getByText('Commits')).toBeVisible();
  await expect(panel.getByRole('link', { name: /view on github/i })).toHaveAttribute('href', /^https:\/\/github\.com\//);

  // Escape closes it.
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  // Screenshot downloads a PNG named after the user.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Screenshot' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('gitropolis-poteto.png');

  expect(apiCalls).toEqual([]); // sample mode never touches the API
});
