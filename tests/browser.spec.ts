import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const sampleButton = 'Try a sample';
const firstCard = '[data-card="line-1"]';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const gpu = location.search === '?loading' ? { requestAdapter: async () => ({ features: new Set(['shader-f16']) }) } : undefined;
    Object.defineProperty(navigator, 'gpu', { value: gpu });
  });
});

test('production Sample mode loads one click, shows evidence, and clears', async ({ page }) => {
  const faults: string[] = [];
  page.on('pageerror', error => faults.push(error.message));
  const outside: string[] = [];
  page.on('request', request => { if (new URL(request.url()).hostname !== '127.0.0.1') outside.push(request.url()); });
  const start = performance.now();
  await page.goto('./');
  await expect(page.locator('#mode')).toHaveText('Sample mode');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Share the work');
  await expect(page.getByRole('list', { name: 'Cost and privacy' })).toContainText('Notes stay on this device');
  await expect(page.getByText('Free to play')).toBeVisible();
  const navigationMs = await page.evaluate(() => Math.round((performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).domContentLoadedEventEnd));
  const sampleStart = performance.now();
  await page.getByRole('button', { name: sampleButton }).click();
  const card = page.locator(firstCard);
  await expect(card).toBeInViewport();
  console.log(JSON.stringify({ domContentLoadedMs: navigationMs, navigationToSampleReadyMs: Math.round(sampleStart - start), clickToFirstVisibleCardMs: Math.round(performance.now() - sampleStart) }));
  const summary = page.locator('#board-status');
  await expect(page.locator('#board')).toBeFocused();
  await expect(summary).toHaveText('4 cards dealt to this week’s board. Use “Move…” to hand a card to the other player.');
  await expect(summary).toBeInViewport();
  await expect(page.locator('[data-card]')).toHaveCount(4);
  await expect(page.locator('.balance-summary')).toContainText('A 9 pts · B 3 pts');
  await expect(page.locator('.balance-note')).toContainText('“Possible” steps are for discussion only.');
  await expect(page.getByText('Student club · example week · CPU-generated sample')).toBeVisible();
  await card.getByText('Source · line 1').click();
  await expect(card.getByText(/A: On Monday I noticed the print deadline/)).toBeVisible();
  await expect(card.getByText(/1 base.*points?\./)).toBeVisible();
  await page.getByText('Make a team charter', { exact: true }).click();
  await page.getByLabel('Player A agrees').check();
  await page.getByRole('button', { name: 'Draw a shuffle' }).click();
  await expect(page.locator('#shuffle-panel')).toBeVisible();
  await page.getByRole('button', { name: 'Clear session' }).click();
  await expect(page.getByText('Session cleared.')).toBeVisible();
  await expect(page.locator('[data-card]')).toHaveCount(0);
  await expect(page.locator('#notes')).toHaveValue('');
  await expect(page.locator('#shuffle-panel')).toBeHidden();
  await expect(page.locator('#approve-a')).not.toBeChecked();
  expect(faults).toEqual([]);
  expect(outside).toEqual([]);
});

test('each sample scene loads a CPU-generated deck with both players', async ({ page }) => {
  await page.goto('./');
  for (const name of ['Student sharehouse', 'Working household', 'Festival team']) {
    const scene = page.getByRole('button', { name, exact: true });
    await scene.click();
    await expect(scene).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('region', { name: 'Player A' }).locator('article').first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'Player B' }).locator('article').first()).toBeVisible();
  }
});

test('drag, approve both players, invalidate approval on move, then export PNG', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: sampleButton }).click();
  const laneA = page.getByRole('region', { name: 'Player A' });
  const laneB = page.getByRole('region', { name: 'Player B' });
  const card = page.locator(firstCard);
  await card.dragTo(laneB.getByRole('heading', { name: 'Player B' }));
  await expect(laneB.locator(firstCard)).toBeVisible();
  await page.getByText('Make a team charter', { exact: true }).click();
  const download = page.getByRole('button', { name: 'Download charter PNG' });
  await expect(download).toHaveAccessibleDescription(/total points, assigned card titles, triggers and follow-ups/);
  await page.getByLabel('Player A agrees').check();
  await expect(download).toBeDisabled();
  await page.getByLabel('Player B agrees').check();
  await expect(download).toBeEnabled();
  await card.getByRole('combobox').selectOption('A');
  await expect(laneA.locator(firstCard)).toBeVisible();
  await expect(page.getByLabel('Player A agrees')).not.toBeChecked();
  await expect(download).toBeDisabled();
  await page.getByLabel('Player A agrees').check();
  await page.getByLabel('Player B agrees').check();
  const fileEvent = page.waitForEvent('download');
  await download.click();
  const file = await fileEvent;
  const bytes = await readFile((await file.path())!);
  expect(file.suggestedFilename()).toBe('chore-loom-charter.png');
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
});

test('shuffle is a question and a proposed split before any card moves', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: sampleButton }).click();
  const initial = await page.locator('.balance-summary').innerText();
  const shuffle = page.getByRole('button', { name: 'Draw a shuffle' });
  await expect(shuffle).toHaveAccessibleDescription('See a suggested split of whole cards between players, then choose whether to apply it.');
  await shuffle.click();
  await expect(page.getByRole('heading', { name: 'Shuffle conversation' })).toBeVisible();
  await expect(page.locator('.shuffle-question')).toContainText('?');
  expect(await page.locator('.balance-summary').innerText()).toBe(initial);
  await page.getByRole('button', { name: 'Keep current split' }).click();
  await expect(page.getByRole('heading', { name: 'Shuffle conversation' })).toBeHidden();
});

test('own notes produce a rules draft and disappear after refresh', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', request => { if (new URL(request.url()).hostname !== '127.0.0.1') outside.push(request.url()); });
  await page.goto('./');
  await page.getByRole('button', { name: 'Use your own notes' }).click();
  await expect(page.getByText(/Local AI needs WebGPU support on this device/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enable local AI' })).toBeDisabled();
  const notes = page.getByLabel('A week of notes');
  await expect(notes).toHaveAccessibleDescription(/Notes stay on this device.*clear notes, cards, shuffle suggestions and approvals/);
  await notes.fill('I noticed the folded signs were missing.');
  const draft = page.getByRole('button', { name: 'Make a rules draft' });
  await expect(draft).toHaveAccessibleDescription(/your own notes right away/);
  await draft.click();
  await expect(page.getByRole('region', { name: 'Unassigned' }).locator('article')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('#notes')).toHaveValue('');
  await expect(page.locator('[data-card]')).toHaveCount(0);
  expect(outside).toEqual([]);
});

test('mobile layout keeps the sample and keyboard/touch move controls in view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await expect(page.getByRole('button', { name: sampleButton })).toBeInViewport();
  await page.getByRole('button', { name: sampleButton }).click();
  await expect(page.locator('#board-status')).toBeInViewport();
  await page.locator(firstCard).getByRole('combobox').selectOption('B');
  await expect(page.getByRole('region', { name: 'Player B' }).locator(firstCard)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('agent manifests resolve under the project path', async ({ page, request }) => {
  await page.goto('./');
  const links = await page.locator('link[rel=alternate]').evaluateAll(elements => elements.map(element => (element as HTMLLinkElement).href));
  expect(links).toHaveLength(2);
  for (const link of links) {
    expect(new URL(link).pathname).toMatch(/^\/chore-loom\//);
    expect((await request.get(link)).ok()).toBeTruthy();
  }
  expect((await (await request.get('./agent.json')).json()).tool).toBe('draft_deck');
});

test('Sample mode stays playable during the optional model load', async ({ page }) => {
  await page.route('**/llm-worker-*.js', route => route.fulfill({ contentType: 'text/javascript', body: 'self.onmessage = () => {};' }));
  await page.goto('./?loading');
  await page.getByRole('button', { name: 'Use your own notes' }).click();
  const enable = page.getByRole('button', { name: 'Enable local AI' });
  await expect(enable).toHaveAccessibleDescription(/335 MB of model files/);
  await enable.click();
  await expect(page.locator('#mode')).toHaveText('Sample mode');
  await expect(page.getByText(/while AI loads \(0%\)/)).toBeVisible();
  await page.getByRole('button', { name: sampleButton }).click();
  await expect(page.locator(firstCard)).toBeInViewport();
  await page.getByRole('button', { name: 'Clear session' }).click();
  await expect(page.locator('[data-card]')).toHaveCount(0);
  await expect(page.locator('#generate')).toHaveText('Enable local AI');
});

test('undo in a new session cannot bring back replaced weekly notes', async ({ page }) => {
  await page.goto('./');
  const open = page.getByRole('button', { name: 'Use your own notes' });
  const notes = page.getByLabel('A week of notes');
  await open.click();
  await notes.fill('A: I washed the towels.\nB: I bought milk.');
  await notes.fill('B: I planned dinner.\nA: I cleaned the sink.');
  await page.getByRole('button', { name: 'Clear session' }).click();
  await open.click();
  await notes.press('ControlOrMeta+z');
  await expect(notes).toHaveValue('');
});
