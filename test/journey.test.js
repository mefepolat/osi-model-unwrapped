// Builds the steps from real recordings and checks that the text fits the way
// the request actually travelled.

import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from '../server/app.js';

// The page's modules read the address bar.
globalThis.location = { hostname: 'example.com' };
const { buildJourney } = await import('../client/src/journey.js');

let server;
let base;

before(async () => {
  ({ server } = createServer());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

async function record({ method = 'POST', message = 'hi', proxied }) {
  const headers = { 'Content-Type': 'application/json' };
  if (proxied) Object.assign(headers, { 'X-Forwarded-For': '203.0.113.7', 'X-Forwarded-Proto': 'https' });
  const body = method === 'POST' ? JSON.stringify({ message }) : undefined;
  const response = await fetch(`${base}/api/messages`, { method, headers, body });
  const data = await response.json();
  const trace = await (await fetch(`${base}/api/traces/${response.headers.get('X-Trace-Id')}`)).json();
  return { method, status: response.status, data, tookMs: 5, trace, protocol: 'h2' };
}

const allText = (steps) => steps.map((step) => [step.title, step.text, step.aside, step.tryIt].join(' ')).join('\n');

test('every step is complete, in all situations', async () => {
  for (const proxied of [false, true]) {
    for (const request of [{ method: 'GET' }, {}, { message: '' }]) {
      const steps = buildJourney(await record({ ...request, proxied }));
      assert.equal(steps.length, proxied ? 32 : 30);
      assert.equal(new Set(steps.map((step) => step.id)).size, steps.length);
      for (const step of steps) {
        for (const key of ['title', 'text', 'analogy', 'view', 'change']) assert.ok(step[key], `${step.id} has no ${key}`);
      }
      assert.doesNotMatch(allText(steps), /undefined|NaN|\[object/);
    }
  }
});

test('running locally, the text never mentions a proxy', async () => {
  assert.doesNotMatch(allText(buildJourney(await record({ proxied: false }))), /proxy|hosting|the host\b/i);
});

test('a proxy on the same computer: no devices in between', async () => {
  const text = allText(buildJourney(await record({ proxied: true })));
  assert.match(text, /both are 127\.0\.0\.1/);
  assert.match(text, /no devices in between/);
  assert.doesNotMatch(text, /data centre/);
});

test('a proxy on another computer: both addresses and the data centre are described', async () => {
  const exchange = await record({ proxied: true });
  exchange.trace.client.ip = '10.0.0.5';
  const text = allText(buildJourney(exchange));
  assert.match(text, /10\.0\.0\.5 for the proxy and 127\.0\.0\.1 for Express/);
  assert.match(text, /data centre/);
  assert.doesNotMatch(text, /same computer|no devices in between/);
});
