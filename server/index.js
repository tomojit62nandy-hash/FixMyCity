import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import { MongoNetworkError, MongoOperationTimeoutError, MongoServerSelectionError } from 'mongodb';
import { Server } from 'socket.io';
import { connectDatabase, getJwtSecret } from './database.js';
import { seedDatabase } from './seed.js';
import { createAuth } from './auth.js';
import { createComplaintsRouter } from './complaints.js';
import { configureIntegrations } from './integrations.js';

const dev = process.argv.includes('--dev');
const demoMode = process.env.DEMO_MODE === 'true' || (!process.env.MONGODB_URI && process.env.DEMO_MODE !== 'false');
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 5173);
const dist = resolve('dist');
if (!dev && !existsSync(resolve(dist, 'index.html'))) {
  console.error('Run npm run build first, or use npm run dev.');
  process.exit(1);
}
if (demoMode && !['127.0.0.1', 'localhost', '::1'].includes(host)) {
  throw new Error('Demo mode is available on the local computer only.');
}

const secret = await getJwtSecret(demoMode);
const integrations = await configureIntegrations();
const db = await connectDatabase();
const app = express();
const server = createServer(app);
let vite;

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

const io = new Server(server, { allowRequest: (req, accept) => accept(null, sameOrigin(req)) });
const auth = createAuth({
  ...db, secret, demoMode, secureCookie: process.env.COOKIE_SECURE === 'true',
  onAccountChanged: (id) => io.to('user:' + id).emit('account:changed'),
});

io.use(async (socket, next) => {
  try {
    const user = await auth.userFromCookie(socket.request.headers.cookie);
    if (!user) return next(new Error('Sign in to receive updates.'));
    socket.data.userId = user._id;
    socket.data.expires = user.sessionExpires;
    next();
  } catch {
    next(new Error('Unable to verify the session.'));
  }
});

io.on('connection', (socket) => {
  socket.join('user:' + socket.data.userId);
  const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, socket.data.expires - Date.now()));
  socket.on('disconnect', () => clearTimeout(expiry));
});

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.set('X-Frame-Options', 'DENY');
  next();
});
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) && !sameOrigin(req)) {
    return res.status(403).json({ message: 'This request must come from Fix My City.' });
  }
  next();
});
app.use('/api', express.json({ limit: '32kb' }));
app.get('/api/health', async (_req, res) => {
  try {
    await db.ping();
    res.json({ status: 'ok', database: 'mongodb' });
  } catch {
    res.status(503).json({ status: 'unavailable', database: 'mongodb' });
  }
});
app.get('/api/config', (_req, res) => res.json(integrations.config));
app.use('/api/auth', auth.router);

function notifyUser(id) {
  io.to('user:' + id).emit('notifications:changed');
}

app.use('/api/complaints', createComplaintsRouter({
  ...db, ...auth, integrations,
  onChanged(id, ownerId) {
    io.emit('complaint:changed', { id });
    if (ownerId) notifyUser(ownerId);
  },
  onNotificationsChanged: notifyUser,
}));
app.use('/api', (_req, res) => res.status(404).json({ message: 'API route not found.' }));

try {
  await seedDatabase(db, demoMode);
  if (dev) {
    const { createServer: createViteServer } = await import('vite');
    vite = await createViteServer({
      server: { middlewareMode: true, hmr: { server }, watch: { ignored: ['**/.data/**'] } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(dist));
    app.get('/{*path}', (_req, res) => res.sendFile(resolve(dist, 'index.html')));
  }
  app.use((error, _req, res, _next) => {
    if (error.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ message: 'Photos must be 4 MB or smaller.' });
    if (error.name === 'MulterError' || error.status === 400) return res.status(400).json({ message: 'The submitted data could not be read.' });
    if (error.status === 413) return res.status(413).json({ message: 'The request is too large.' });
    if (error instanceof MongoNetworkError || error instanceof MongoOperationTimeoutError || error instanceof MongoServerSelectionError) {
      return res.status(503).json({ message: 'The database is temporarily unavailable. Please try again in a moment.' });
    }
    integrations.captureServerError(error);
    console.error('Unexpected API error:', error.name);
    res.status(500).json({ message: 'Something went wrong. Please try again.' });
  });

  await new Promise((ready, fail) => {
    server.once('error', fail);
    server.listen(port, host, ready);
  });
  const url = 'http://' + host + ':' + server.address().port;
  console.log('Fix My City is running at ' + url + (demoMode ? ' (demo mode)' : ''));
  process.send?.({ url });
} catch (error) {
  await vite?.close();
  await db.close();
  throw error;
}

let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  await vite?.close();
  await io.close();
  await db.close();
  process.exit(0);
}
process.on('SIGINT', close);
process.on('SIGTERM', close);
if (process.send) process.on('disconnect', close);
