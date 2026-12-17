import { expect, test } from '@playwright/test';

test('citizen submits a report, admin assigns it, municipal staff resolves it', async ({ page, context, browser, baseURL }, testInfo) => {
  test.setTimeout(60000);
  const base = new URL(baseURL);
  const externalRequests = [];
  const errors = [];
  const title = 'Pothole at the interview test crossing';
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 22.57983, longitude: 88.37219, accuracy: 15 });
  const inspect = (tab) => {
    tab.on('pageerror', (error) => errors.push(error.message));
    tab.on('request', (request) => {
      if (new URL(request.url()).origin !== base.origin) externalRequests.push(request.url());
    });
  };
  inspect(page);
  await page.goto('/');
  await expect(page).toHaveTitle(/Fix My City/);
  await page.getByRole('button', { name: 'Citizen', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Ananya.' })).toBeVisible();
  await expect(page.getByRole('banner').getByText('Live location · 22.5798, 88.3722')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Recent reports' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('desktop-overview.png'), fullPage: true });
  await page.getByRole('link', { name: 'Report an issue' }).last().click();
  await page.getByLabel('Issue title').fill(title);
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('roads');
  await page.getByLabel('Description').fill('A pothole beside the bus shelter needs a permanent repair.');
  await expect(page.getByText('Kolkata · offline landmark map')).toBeVisible();
  await page.getByLabel('Address or landmark').fill('Test crossing, Kolkata');
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByRole('textbox', { name: 'Latitude' })).toHaveValue('22.579830');
  await expect(page.getByRole('textbox', { name: 'Longitude' })).toHaveValue('88.372190');
  await expect(page.getByText('Estimated location accuracy: ±15 m')).toBeVisible();
  await page.getByLabel('Choose a photo').setInputFiles({
    name: 'report.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aG1sAAAAASUVORK5CYII=', 'base64'),
  });
  await page.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  const path = new URL(page.url()).pathname;
  const attachment = page.getByRole('img', { name: 'Photo attached to ' + title });
  await expect(attachment).toBeVisible();
  await expect.poll(() => attachment.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  const saved = await page.request.get('/api/complaints/' + path.split('/').at(-1));
  expect((await saved.json()).complaint.location.coordinates).toEqual([88.37219, 22.57983]);
  await page.reload();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  const admin = await browser.newPage({ baseURL });
  const municipal = await browser.newPage({ baseURL });
  const inboxTab = await context.newPage();
  inspect(admin);
  inspect(municipal);
  inspect(inboxTab);
  try {
    await admin.goto('/login');
    await admin.getByRole('button', { name: 'Administrator' }).click();
    await expect(admin.getByRole('heading', { name: 'City operations' })).toBeVisible();
    await expect(admin.getByRole('heading', { name: 'Reports by category' })).toBeVisible();
    await admin.getByRole('link', { name: 'All complaints' }).click();
    await admin.getByRole('textbox', { name: 'Search reports' }).fill(title);
    await admin.getByRole('link', { name: new RegExp('^' + title) }).click();
    await admin.getByRole('combobox', { name: 'Assign department' }).selectOption('roads');
    await admin.getByRole('button', { name: 'Assign department' }).click();
    await expect(admin.getByText('Assigned to Roads & Infrastructure')).toBeVisible();
    await admin.getByRole('combobox', { name: 'Priority' }).selectOption('high');
    await admin.getByRole('button', { name: 'Save priority' }).click();
    await expect(admin.getByText('Priority set to High')).toBeVisible();

    await municipal.goto('/login');
    await municipal.getByRole('button', { name: 'Municipal staff' }).click();
    await expect(municipal.getByRole('heading', { name: 'Municipal dashboard' })).toBeVisible();
    await municipal.getByRole('link', { name: 'Work queue', exact: true }).click();
    await municipal.getByRole('link', { name: new RegExp('^' + title) }).click();
    await municipal.getByRole('combobox', { name: 'Next status' }).selectOption('in_progress');
    await municipal.getByRole('button', { name: 'Update status' }).click();
    await expect(municipal.getByText('Status updated to In progress')).toBeVisible();
    await municipal.getByRole('combobox', { name: 'Next status' }).selectOption('resolved');
    await municipal.getByLabel('Update note').fill('The damaged surface was repaired.');
    await municipal.getByRole('button', { name: 'Update status' }).click();
    await expect(page.getByText('Status updated to Resolved')).toBeVisible();
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: /Notifications/ }).click();
    await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
    await expect(page.getByRole('link', { name: new RegExp('Status updated to Resolved ' + title) })).toBeVisible();
    await inboxTab.goto('/notifications');
    await expect(inboxTab.getByText('Live updates')).toBeVisible();
    await expect(inboxTab.getByRole('button', { name: 'Mark all as read' })).toBeVisible();
    await page.getByRole('button', { name: 'Mark all as read' }).click();
    await expect(page.getByRole('button', { name: 'Mark all as read' })).toHaveCount(0);
    await expect(inboxTab.getByRole('button', { name: 'Mark all as read' })).toHaveCount(0);
  } finally {
    await admin.close();
    await municipal.close();
    await inboxTab.close();
  }
  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});

test('mobile navigation and access restrictions', async ({ page }, testInfo) => {
  test.setTimeout(45000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/accounts');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole('button', { name: 'Citizen', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Ananya.' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('mobile-overview.png'), fullPage: true });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Community', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Community reports' })).toBeVisible();
  await page.goto('/accounts');
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  for (const [path, heading] of [
    ['/reports', 'My reports'],
    ['/reports/new', 'Report an issue'],
    ['/reports/FMC-1048', 'Pothole near the bus stop'],
    ['/notifications', 'Notifications'],
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  }
  await page.goto('/unknown-page');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to overview' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Ananya.' })).toBeVisible();
});
