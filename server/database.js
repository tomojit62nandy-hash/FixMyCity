import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server-core';

export const dataDirectory = resolve(process.env.DATA_DIR || '.data');
export const binaryDirectory = resolve(process.env.MONGODB_DOWNLOAD_DIR || '.data/bin');

function superviseLocalDatabase(server, options) {
  const port = server.instanceInfo.port;
  let closing = false;
  let timer;
  let recovery;

  function scheduleRestart(delay = 750) {
    if (closing || timer || recovery) return;
    timer = setTimeout(() => {
      timer = undefined;
      recovery = restart().then((running) => {
        recovery = undefined;
        if (!running) scheduleRestart(5000);
      });
    }, delay);
    timer.unref();
  }

  async function restart() {
    try {
      server.instanceInfo.instance.off('instanceClosed', onClose);
      await server.stop({ doCleanup: false });
      if (closing) return false;
      // Reuse the port so the existing MongoClient can reconnect.
      server = await MongoMemoryServer.create({
        ...options,
        instance: { ...options.instance, port, portGeneration: false },
      });
      const { instance } = server.instanceInfo;
      instance.on('instanceClosed', onClose);
      return instance.mongodProcess?.exitCode === null && instance.mongodProcess?.signalCode === null;
    } catch (error) {
      console.error('Local MongoDB restart failed:', error.name);
      return false;
    }
  }

  function onClose() {
    console.warn('Local MongoDB stopped. Attempting to restart it.');
    scheduleRestart();
  }

  server.instanceInfo.instance.on('instanceClosed', onClose);
  return async () => {
    closing = true;
    clearTimeout(timer);
    await recovery;
    server.instanceInfo.instance.off('instanceClosed', onClose);
    await server.stop({ doCleanup: false });
  };
}

export async function connectDatabase() {
  let stopLocalDatabase;
  let uri = process.env.MONGODB_URI;
  if (!uri) {
    const dbPath = resolve(dataDirectory, 'db');
    await mkdir(dbPath, { recursive: true });
    process.env.MONGOMS_RUNTIME_DOWNLOAD = 'false';
    try {
      const options = {
        binary: { downloadDir: binaryDirectory },
        instance: { dbPath, storageEngine: 'wiredTiger', ip: '127.0.0.1' },
      };
      const localServer = await MongoMemoryServer.create(options);
      uri = localServer.getUri();
      stopLocalDatabase = superviseLocalDatabase(localServer, options);
    } catch (error) {
      if (error.name === 'BinaryNotFoundError') {
        throw new Error('MongoDB is not installed. Run npm run setup:db once or provide MONGODB_URI.');
      }
      throw error;
    }
  }

  const client = new MongoClient(uri, { promoteBuffers: true, serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    const db = client.db(process.env.MONGODB_DATABASE || 'fix_my_city');
    const users = db.collection('users');
    const complaints = db.collection('complaints');
    await Promise.all([
      users.createIndex({ email: 1 }, { unique: true }),
      complaints.createIndex({ location: '2dsphere' }),
      complaints.createIndex({ citizenId: 1, createdAt: -1 }),
      complaints.createIndex({ department: 1, status: 1, updatedAt: -1 }),
    ]);
    return {
      users,
      complaints,
      ping: () => db.command({ ping: 1 }, { timeoutMS: 2500 }),
      async close() {
        await client.close();
        await stopLocalDatabase?.();
      },
    };
  } catch (error) {
    await client.close();
    await stopLocalDatabase?.();
    throw error;
  }
}

export async function getJwtSecret(demoMode) {
  if (process.env.JWT_SECRET?.length >= 32) return process.env.JWT_SECRET;
  if (!demoMode) throw new Error('Set JWT_SECRET to a random value of at least 32 characters.');
  await mkdir(dataDirectory, { recursive: true });
  const file = resolve(dataDirectory, 'jwt-secret');
  try {
    await writeFile(file, randomBytes(48).toString('hex'), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  return (await readFile(file, 'utf8')).trim();
}
