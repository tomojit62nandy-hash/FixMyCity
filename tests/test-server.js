import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';

export async function startTestServer({ label, port = '0', dev = false }) {
  const runId = randomUUID().replaceAll('-', '');
  const dataDir = '.data/' + label + '-' + runId;
  const child = fork('server/index.js', dev ? ['--dev'] : [], {
    env: {
      ...process.env,
      PORT: port, HOST: '127.0.0.1', DATA_DIR: dataDir,
      MONGODB_DATABASE: 'fmc_' + label + '_' + runId, MONGODB_URI: process.env.TEST_MONGODB_URI || '',
      DEMO_MODE: 'true', ENABLE_EXTERNAL_SERVICES: 'false', COOKIE_SECURE: 'false',
    },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });

  async function close() {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    const timeout = setTimeout(() => child.kill(), 8000);
    if (child.connected) child.disconnect();
    try { await exited; } finally { clearTimeout(timeout); }
  }

  let output = '';
  function capture(chunk) { output = (output + chunk).slice(-6000); }
  child.stdout.on('data', capture);
  child.stderr.on('data', capture);
  try {
    const url = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Test server timed out.\n' + output)), 60000);
      child.once('error', (error) => { clearTimeout(timeout); reject(error); });
      child.once('exit', (code) => { clearTimeout(timeout); reject(new Error('Test server exited (' + code + ').\n' + output)); });
      child.once('message', ({ url }) => { clearTimeout(timeout); resolve(url); });
    });
    return { close, url, dataDir, logs: () => output };
  } catch (error) {
    await close();
    throw error;
  }
}
