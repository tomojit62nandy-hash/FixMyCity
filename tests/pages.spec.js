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
    navigator.geolocation.watchPosition = (respond) => {
      window.deliverPosition = () => respond({ coords: { latitude: 22.63, longitude: 88.48, accuracy: 30 } });
      return 1;
    };
  });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Finding location…' })).toBeDisabled();
  await page.getByRole('textbox', { name: 'Latitude' }).fill('22.56');
  await page.getByRole('textbox', { name: 'Longitude' }).fill('88.35');
  await page.evaluate(() => window.deliverPosition());
  await expect(page.getByRole('textbox', { name: 'Latitude' })).toHaveValue('22.56');
  await expect(page.getByRole('textbox', { name: 'Longitude' })).toHaveValue('88.35');
  await expect(page.getByText(/Estimated location accuracy/)).toHaveCount(0);
});

test('each citizen follows their own live location and submits a pin-only report', async ({ browser, baseURL }) => {
  test.setTimeout(60000);
  const first = await browser.newContext({ baseURL, geolocation: { latitude: 22.58, longitude: 88.37, accuracy: 15 } });
  const second = await browser.newContext({
    baseURL, permissions: ['geolocation'],
    geolocation: { latitude: -33.86882, longitude: 151.209296, accuracy: 20 },
  });

  async function registerResident(context, name) {
    const page = await context.newPage();
    await page.goto('/register');
    await page.getByLabel('Full name').fill(name);
    await page.getByLabel('Email address').fill(name.toLowerCase() + '@fixmycity.demo');
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Welcome, ' + name + '.' })).toBeVisible();
    return page;
  }

  async function submitReport(page, title, expectedCoordinates) {
    await expect(page.getByLabel('Address or landmark')).toHaveValue('');
    await page.getByLabel('Issue title').fill(title);
    await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('water');
    await page.getByLabel('Description').fill('A civic issue at the current device location for this test.');
    await page.getByRole('button', { name: 'Submit report' }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    const response = await page.request.get('/api/complaints/' + new URL(page.url()).pathname.split('/').at(-1));
    expect(response.ok()).toBe(true);
    const { complaint } = await response.json();
    expect(complaint.address).toBe('Pinned location');
    expect(complaint.location.coordinates).toEqual(expectedCoordinates);
    return complaint.id;
  }

  try {
    const firstResident = await registerResident(first, 'Riya');
    await expect(firstResident.getByRole('button', { name: 'Enable live location' })).toBeVisible();
    await first.grantPermissions(['geolocation']);
    await expect(firstResident.getByRole('banner').getByText('Live location · 22.5800, 88.3700')).toBeVisible();
    const secondResident = await registerResident(second, 'Daniel');
    await expect(secondResident.getByRole('banner').getByText('Live location · -33.8688, 151.2093')).toBeVisible();

    await firstResident.getByRole('navigation').getByRole('link', { name: 'Report an issue' }).click();
    await secondResident.getByRole('navigation').getByRole('link', { name: 'Report an issue' }).click();
    await expect(firstResident.getByRole('textbox', { name: 'Latitude' })).toHaveValue('22.580000');
    await expect(secondResident.getByRole('textbox', { name: 'Latitude' })).toHaveValue('-33.868820');
    await expect(secondResident.getByText('Offline map · pinned coordinates')).toBeVisible();

    await first.setGeolocation({ latitude: 22.5990123, longitude: 88.3880123, accuracy: 12 });
    await expect(firstResident.getByRole('banner').getByText('Live location · 22.5990, 88.3880')).toBeVisible();
    await expect(firstResident.getByRole('textbox', { name: 'Latitude' })).toHaveValue('22.599012');
    await expect(secondResident.getByRole('textbox', { name: 'Latitude' })).toHaveValue('-33.868820');
    const firstReport = await submitReport(firstResident, 'Water leak at the first current location', [88.3880123, 22.5990123]);
    const secondReport = await submitReport(secondResident, 'Water leak at the second current location', [151.209296, -33.86882]);
    for (const [context, otherReport] of [[first, secondReport], [second, firstReport]]) {
      const response = await context.request.get('/api/complaints/' + otherReport);
      const { complaint } = await response.json();
      expect(complaint.location).toBeUndefined();
    }
  } finally {
    await first.close();
    await second.close();
  }
});
