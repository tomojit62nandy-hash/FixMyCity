import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { io } from 'socket.io-client';
import { startTestServer } from './test-server.js';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aG1sAAAAASUVORK5CYII=', 'base64');
let server;

before(async () => {
  server = await startTestServer({ label: 'api', dev: true });
});

after(() => server?.close());

function request(path, { cookie, body, headers, ...options } = {}) {
  const json = body !== undefined && !(body instanceof FormData);
  return fetch(server.url + '/api' + path, {
    ...options,
    body: json ? JSON.stringify(body) : body,
    headers: { ...(cookie && { cookie }), ...(json && { 'content-type': 'application/json' }), ...headers },
  });
}

async function login(account) {
  const response = await request('/auth/login', {
    method: 'POST',
    body: { email: account + '@fixmycity.demo', password: 'CityDemo123!' },
  });
  assert.equal(response.status, 200);
  const cookie = response.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  return cookie.split(';')[0];
}

function payload({ title = 'Deep pothole at the crossing', includePhoto = false, confirmDuplicate } = {}) {
  const form = new FormData();
  for (const [name, value] of Object.entries({
    title, address: 'Test crosswalk, west entrance', description: 'This pothole needs repair near the pedestrian crossing.',
    category: 'roads', lat: '22.567501', lng: '88.370001',
  })) form.set(name, value);
  if (includePhoto) form.set('photo', new Blob([png], { type: 'image/png' }), 'pothole.png');
  if (confirmDuplicate) form.set('confirmDuplicate', confirmDuplicate);
  return form;
}

test('offline demo configuration, login and protected routes', async () => {
  assert.deepEqual(await (await request('/config')).json(), {});
  assert.equal((await request('/complaints')).status, 401);
  const citizen = await login('citizen');
  assert.equal((await request('/auth/users', { cookie: citizen })).status, 403);
  const crossed = await request('/auth/logout', { cookie: citizen, method: 'POST', headers: { origin: 'https://example.com' } });
  assert.equal(crossed.status, 403);

  const inputs = { name: 'Test Resident', email: 'registered@fixmycity.demo', password: 'Resident-1234', role: 'admin' };
  const response = await request('/auth/register', { body: inputs, method: 'POST' });
  assert.equal(response.status, 201);
  assert.equal((await response.json()).user.role, 'citizen');
  assert.equal((await request('/auth/register', { body: inputs, method: 'POST' })).status, 409);
});

test('citizen to department workflow, duplicates, private photos, voting and live notifications', async () => {
  const [citizen, neighbor, admin, roads] = await Promise.all(['citizen', 'neighbor', 'admin', 'roads'].map(login));
  const create = await request('/complaints', { cookie: citizen, method: 'POST', body: payload({ includePhoto: true }) });
  assert.equal(create.status, 201);
  const { complaint: submitted } = await create.json();
  const path = '/complaints/' + submitted.id;
  const photo = await request(path + '/photo', { cookie: citizen });
  assert.equal(photo.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), png);
  assert.equal((await request(path + '/photo', { cookie: neighbor })).status, 404);
  const otherView = await (await request(path, { cookie: neighbor })).json();
  assert.equal(otherView.complaint.description, undefined);
  assert.equal(otherView.complaint.location, undefined);
  assert.equal((await request(path, { cookie: roads, method: 'PATCH', body: { status: 'in_progress', revision: 0 } })).status, 403);

  const dupe = await request('/complaints', { cookie: neighbor, method: 'POST', body: payload() });
  assert.equal(dupe.status, 409);
  assert.equal((await dupe.json()).duplicate.id, submitted.id);
  const confirmed = await request('/complaints', { cookie: neighbor, method: 'POST', body: payload({ confirmDuplicate: submitted.id }) });
  assert.equal(confirmed.status, 201);
  assert.equal((await confirmed.json()).complaint.duplicateOf, submitted.id);

  const vote = () => request(path + '/vote', { cookie: neighbor, method: 'PUT', body: { voted: true } });
  assert.equal((await (await vote()).json()).complaint.votes, 1);
  assert.equal((await (await vote()).json()).complaint.votes, 1);
  const socket = io(server.url, { extraHeaders: { cookie: citizen }, reconnection: false, timeout: 7000, autoConnect: false });
  try {
    const connected = Promise.race([
      once(socket, 'connect'),
      once(socket, 'connect_error').then(([error]) => { throw error; }),
    ]);
    socket.connect();
    await connected;
    const update = (cookie, body) => request(path, { cookie, method: 'PATCH', body });
    const notified = once(socket, 'notifications:changed', { signal: AbortSignal.timeout(7000) });
    const assignment = await update(admin, { department: 'roads', priority: 'high', revision: 0 });
    assert.equal(assignment.status, 200);
    assert.equal((await assignment.json()).complaint.status, 'assigned');
    await notified;
    assert.equal((await update(admin, { priority: 'urgent', revision: 0 })).status, 409);
    assert.equal((await update(roads, { status: 'resolved', revision: 1 })).status, 400);
    assert.equal((await update(roads, { status: 'in_progress', revision: 1 })).status, 200);
    assert.equal((await update(roads, { status: 'resolved', revision: 2, note: 'Road surface repaired.' })).status, 200);
    assert.equal((await (await request(path, { cookie: citizen })).json()).complaint.history.at(-1).note, 'Road surface repaired.');
    const { notifications } = await (await request('/complaints/notifications', { cookie: citizen })).json();
    assert.ok(notifications.some((item) => item.complaintId === submitted.id && item.text.includes('Resolved') && item.unread));
    assert.equal((await request('/complaints/notifications/read', { cookie: citizen, method: 'POST', body: { through: notifications[0].at } })).status, 204);
    assert.ok((await (await request('/complaints/notifications', { cookie: citizen })).json()).notifications.every((item) => !item.unread));
  } finally {
    socket.disconnect();
  }
});

test('registration works after the local MongoDB process stops and restarts', {
  skip: Boolean(process.env.TEST_MONGODB_URI),
  timeout: 30000,
}, async () => {
  const lockPath = join(server.dataDir, 'db', 'mongod.lock');
  const oldPid = Number(await readFile(lockPath, 'utf8'));
  assert.ok(Number.isSafeInteger(oldPid) && oldPid > 1);
  assert.equal((await request('/health')).status, 200);
  process.kill(oldPid, 'SIGTERM');

  let ready = false;
  const deadline = Date.now() + 18000;
  while (!ready && Date.now() < deadline) {
    await delay(250);
    const pid = Number(await readFile(lockPath, 'utf8').catch(() => ''));
    if (pid > 1 && pid !== oldPid) {
      ready = (await request('/health', { signal: AbortSignal.timeout(3500) }).catch(() => null))?.ok === true;
    }
  }
  assert.ok(ready, 'The local MongoDB process should restart and pass the health check.\n' + server.logs());
  const response = await request('/auth/register', {
    method: 'POST',
    body: { name: 'Recovery Check', email: 'recovery@fixmycity.demo', password: 'Resident-1234' },
  });
  assert.equal(response.status, 201);
  const session = response.headers.get('set-cookie').split(';')[0];
  assert.equal((await request('/auth/me', { cookie: session })).status, 200);
  const prior = await login('citizen');
  assert.ok((await (await request('/complaints', { cookie: prior })).json()).complaints.some(({ id }) => id === 'FMC-1048'));
});
