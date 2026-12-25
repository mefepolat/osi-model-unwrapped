// On a host, a proxy sends many visitors' requests over one connection. These
// tests act as that proxy and check that no visitor sees another one's data.

import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
import { createServer } from '../server/app.js';

const ALICE = 'a'.repeat(32);
const BOB = 'b'.repeat(32);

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

async function proxyConnection() {
  const socket = net.connect(server.address().port, '127.0.0.1');
  await once(socket, 'connect');
  return socket;
}

function forward(socket, { visitor, method = 'GET', path = '/api/messages', body = '', type = 'application/json', length }) {
  const lines = [
    `${method} ${path} HTTP/1.1`,
    'Host: example.com',
    'X-Forwarded-For: 203.0.113.7, 10.0.0.1',
    'X-Forwarded-Proto: https',
    `X-Visitor-Id: ${visitor}`,
  ];
  if (body) lines.push(`Content-Type: ${type}`, `Content-Length: ${length ?? Buffer.byteLength(body)}`);
  return new Promise((resolve) => {
    let reply = '';
    const onData = (chunk) => {
      reply += chunk;
      const headEnd = reply.indexOf('\r\n\r\n');
      const expected = Number(/content-length: (\d+)/i.exec(reply)?.[1]);
      if (headEnd === -1 || Buffer.byteLength(reply) < headEnd + 4 + expected) return;
      socket.off('data', onData);
      resolve({
        status: Number(reply.split(' ')[1]),
        head: reply.slice(0, headEnd),
        json: JSON.parse(reply.slice(headEnd + 4)),
        traceId: /x-trace-id: (\S+)/i.exec(reply)?.[1],
      });
    };
    socket.on('data', onData);
    socket.write(`${lines.join('\r\n')}\r\n\r\n${body}`);
  });
}

const traceFor = async ({ traceId }) => (await fetch(`${base}/api/traces/${traceId}`)).json();

test('visitors only see their own messages', async () => {
  const socket = await proxyConnection();
  await forward(socket, { visitor: ALICE, method: 'POST', body: '{"message":"secret"}' });
  const texts = async (visitor) => (await forward(socket, { visitor })).json.messages.map((message) => message.text);
  assert.deepEqual(await texts(ALICE), ['Hello from the server', 'secret']);
  assert.deepEqual(await texts(BOB), ['Hello from the server']);
  socket.destroy();
});

test('a message sent without a visitor id is not kept for anyone', async () => {
  const socket = await proxyConnection();
  const reply = await forward(socket, { visitor: 'not-valid', method: 'POST', body: '{"message":"nobody"}' });
  assert.equal(reply.status, 201);
  assert.equal((await forward(socket, { visitor: 'not-valid' })).json.messages.length, 1);
  socket.destroy();
});

test("a recording does not mention other visitors' requests on the shared connection", async () => {
  const socket = await proxyConnection();
  const alice = await forward(socket, { visitor: ALICE, method: 'POST', body: '{"message":"secret"}' });
  await forward(socket, { visitor: ALICE, path: `/api/traces/${alice.traceId}` });
  const trace = await traceFor(await forward(socket, { visitor: BOB }));
  assert.equal(trace.connection.requestNumber, 3);
  assert.ok(!JSON.stringify(trace).includes(alice.traceId));
  assert.ok(!JSON.stringify(trace).includes('secret'));
  socket.destroy();
});

test('without a proxy, earlier requests are listed but recording ids are hidden', async () => {
  const socket = await proxyConnection();
  const send = (path) =>
    new Promise((resolve) => {
      socket.once('data', (chunk) => resolve({ traceId: /x-trace-id: (\S+)/i.exec(chunk)?.[1] }));
      socket.write(`GET ${path} HTTP/1.1\r\nHost: example.com\r\n\r\n`);
    });
  await send('/api/traces/some-id');
  const trace = await traceFor(await send('/api/messages'));
  assert.equal(trace.proxy, null);
  assert.deepEqual(trace.connection.earlierRequests, ['GET /api/traces/...']);
  socket.destroy();
});

test('a request answered before it has fully arrived closes the connection', async () => {
  const socket = await proxyConnection();
  const closed = once(socket, 'close');
  const reply = await forward(socket, { visitor: ALICE, method: 'POST', type: 'text/plain', body: 'first half', length: 500 });
  assert.equal(reply.status, 400);
  assert.match(reply.head, /connection: close/i);
  await closed;
});

test('a complete request keeps the connection open', async () => {
  const socket = await proxyConnection();
  const reply = await forward(socket, { visitor: ALICE, method: 'POST', body: '{"message":"hi"}' });
  assert.doesNotMatch(reply.head, /connection: close/i);
  assert.equal((await traceFor(await forward(socket, { visitor: ALICE }))).connection.requestNumber, 2);
  socket.destroy();
});

test("the proxy's report about the visitor is described, and nothing may be cached", async () => {
  const socket = await proxyConnection();
  const reply = await forward(socket, { visitor: BOB });
  const { proxy, client } = await traceFor(reply);
  assert.deepEqual(proxy, {
    visitorIp: '203.0.113.7',
    scheme: 'https',
    addedHeaders: ['X-Forwarded-For', 'X-Forwarded-Proto'],
  });
  assert.equal(client.port, socket.localPort);
  assert.match(reply.head, /cache-control: no-store/i);
  socket.destroy();
});
