import { startTestServer } from './test-server.js';

export default async function setup() {
  const server = await startTestServer({ label: 'playwright', port: process.env.PLAYWRIGHT_PORT || '5181' });
  return server.close;
}
