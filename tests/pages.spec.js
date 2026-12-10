import { expect, test } from '@playwright/test';

const email = 'pages-audit@fixmycity.demo';
const password = 'PagesAudit-1234';

async function login(page, credentials) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(credentials.email);
  await page.getByLabel('Password').fill(credentials.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

async function register(page) {
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Demo Staff Candidate');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
}

test('citizen registration, sign-in and admin account management', async ({ page, browser, baseURL }) => {
  test.setTimeout(60000);
  await register(page);
  await expect(page.getByRole('heading', { name: 'Welcome, Demo.' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await register(page);
  await expect(page.getByRole('alert')).toHaveText('An account already uses that email.');
  await login(page, { email, password: 'wrong-pass' });
  await expect(page.getByRole('alert')).toHaveText('The email or password is incorrect.');
  await login(page, { email, password });
  await expect(page.getByRole('heading', { name: 'Welcome, Demo.' })).toBeVisible();

  const admin = await browser.newPage({ baseURL });
  try {
    await admin.goto('/login');
    await admin.getByRole('button', { name: 'Administrator' }).click();
    await admin.getByRole('link', { name: 'Manage users' }).click();
    await expect(admin.getByRole('heading', { name: 'Manage users' })).toBeVisible();
    const account = admin.locator('form').filter({ hasText: email });
    await account.getByRole('combobox', { name: 'Role' }).selectOption('department');
    await account.getByRole('combobox', { name: 'Department' }).selectOption('electrical');
    await account.getByRole('button', { name: 'Save' }).click();
    await expect(account.getByRole('status')).toHaveText('Saved.');
    await page.goto('/reports');
    await expect(page.getByRole('heading', { name: 'Work queue' })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Streetlights out on Lane 3/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Pothole near the bus stop/ })).toHaveCount(0);
    await page.goto('/reports/FMC-1048');
    await expect(page.getByRole('link', { name: 'Reports', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Description' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Reports', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Work queue' })).toBeVisible();
    await expect(page.getByText('Live updates')).toBeVisible();
    await account.getByRole('checkbox', { name: 'Active' }).uncheck();
    await account.getByRole('button', { name: 'Save' }).click();
    await expect(account.getByRole('status')).toHaveText('Saved.');
    await expect(page).toHaveURL(/\/login$/);
    await login(page, { email, password });
    await expect(page.getByRole('alert')).toHaveText('The email or password is incorrect.');
  } finally {
    await admin.close();
  }
});

test('community search and voting, duplicate report review, and report filters', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Citizen', exact: true }).click();
  await page.getByRole('link', { name: 'Community', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search reports' }).fill('water flowing');
  await page.getByRole('combobox', { name: 'Filter by category' }).selectOption('water');
  await page.getByRole('link', { name: 'Water flowing onto the main road', exact: true }).click();
  await page.getByRole('button', { name: 'Support this report' }).click();
  await expect(page.getByRole('button', { name: 'Remove support' })).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await page.getByRole('button', { name: 'Remove support' }).click();
  await expect(page.getByRole('button', { name: 'Support this report' })).toHaveAttribute('aria-pressed', 'false');

  const title = 'Another pothole beside Esplanade';
  await page.goto('/reports/new');
  await page.getByLabel('Issue title').fill(title);
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('roads');
  await page.getByLabel('Description').fill('A second pothole near the station entrance has appeared.');
  await page.getByLabel('Address or landmark').fill('Esplanade');
  await page.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.getByText('A similar open report exists nearby')).toBeVisible();
  await page.getByRole('button', { name: 'Submit a separate report' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByRole('link', { name: 'FMC-1048', exact: true })).toHaveAttribute('href', '/reports/FMC-1048');
  await page.getByRole('link', { name: 'My reports', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search reports' }).fill(title);
  await page.getByRole('combobox', { name: 'Filter by status' }).selectOption('resolved');
  await expect(page.getByRole('heading', { name: 'No reports found' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Filter by status' }).selectOption('reported');
  await expect(page.getByRole('link', { name: new RegExp('^' + title) })).toBeVisible();
});

test('location fallback and manual coordinates survive a late browser response', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation(null);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Citizen', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Ananya.' })).toBeVisible();
  await page.goto('/reports/new');
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByRole('alert')).toHaveText(/Your location could not be read/);
  await expect(page.getByLabel('Address or landmark')).toBeEditable();
  await expect(page.getByRole('textbox', { name: 'Latitude' })).toHaveValue('');

  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (respond) => {
      window.deliverPosition = () => respond({ coords: { latitude: 22.63, longitude: 88.48, accuracy: 30 } });
    };
  });
  await page.reload();
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByRole('button', { name: 'Finding location…' })).toBeDisabled();
  await page.getByRole('textbox', { name: 'Latitude' }).fill('22.56');
  await page.getByRole('textbox', { name: 'Longitude' }).fill('88.35');
  await page.evaluate(() => window.deliverPosition());
  await expect(page.getByRole('textbox', { name: 'Latitude' })).toHaveValue('22.56');
  await expect(page.getByRole('textbox', { name: 'Longitude' })).toHaveValue('88.35');
  await expect(page.getByText(/Estimated location accuracy/)).toHaveCount(0);
});
