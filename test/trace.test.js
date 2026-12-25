// These tests talk to the server over a plain TCP socket, so they know exactly
// which bytes were sent and received, and compare them with the recording.

import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
import { createServer } from '../server/app.js';

let server;
let port;

before(async () => {
  ({ server } = createServer());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  port = server.address().port;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

async function connect() {
  const socket = net.connect(port, '127.0.0.1');
  await once(socket, 'connect');
  return socket;
}

/** Sends raw bytes and resolves with the raw response once its body is complete. */
function exchange(socket, bytes) {
  return new Promise((resolve, reject) => {
    let response = Buffer.alloc(0);
    const onData = (chunk) => {
      response = Buffer.concat([response, chunk]);
      const headEnd = response.indexOf('\r\n\r\n');
      if (headEnd === -1) return;
      const length = Number(/content-length: (\d+)/i.exec(response.toString('latin1'))[1]);
      if (response.length < headEnd + 4 + length) return;
      socket.off('data', onData);
      resolve(response);
    };
    socket.on('data', onData);
    socket.once('error', reject);
    socket.write(bytes);
  });
}

const get = () => Buffer.from(`GET /api/messages HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n\r\n`);

function post(body) {
  const bytes = Buffer.from(body);
  return Buffer.concat([
    Buffer.from(
      `POST /api/messages HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nContent-Type: application/json\r\nContent-Length: ${bytes.length}\r\n\r\n`,
    ),
    bytes,
  ]);
}

async function traceFor(response) {
  const id = /x-trace-id: (\S+)/i.exec(response.toString('latin1'))[1];
  const reply = await fetch(`http://127.0.0.1:${port}/api/traces/${id}`);
  assert.equal(reply.status, 200);
  return reply.json();
}

/** The HTTP bytes inside a rebuilt frame. */
function httpBytes({ frame, parts }) {
  const { start } = parts.head;
  return Buffer.from(frame, 'hex').subarray(start, start + parts.head.length + parts.body.length);
}

test('GET: the recording holds the exact bytes that crossed the socket', async () => {
  const socket = await connect();
  const sent = get();
  const received = await exchange(socket, sent);
  const trace = await traceFor(received);

  assert.deepEqual(httpBytes(trace.request), sent);
  assert.deepEqual(httpBytes(trace.response), received);
  assert.equal(trace.browser.port, socket.localPort);
  assert.equal(trace.server.port, port);
  assert.equal(trace.request.bodyLength, 0);
  assert.equal(trace.connection.requestNumber, 1);
  socket.destroy();
});

test('POST: body survives non-ASCII text and is counted in bytes', async () => {
  const socket = await connect();
  const body = JSON.stringify({ message: 'Merhaba dünya 👋' });
  const sent = post(body);
  const received = await exchange(socket, sent);
  const trace = await traceFor(received);

  assert.match(received.toString(), /^HTTP\/1\.1 201 /);
  assert.deepEqual(httpBytes(trace.request), sent);
  assert.equal(trace.request.bodyText, body);
  assert.equal(trace.request.bodyLength, Buffer.byteLength(body));
  assert.ok(trace.request.bodyLength > body.length);
  socket.destroy();
});

test('a second request on one connection continues the byte count', async () => {
  const socket = await connect();
  const first = get();
  const firstReply = await exchange(socket, first);
  const second = post('{"message":"again"}');
  const trace = await traceFor(await exchange(socket, second));

  assert.equal(trace.connection.requestNumber, 2);
  assert.deepEqual(trace.connection.earlierRequests, ['GET /api/messages']);
  assert.equal(trace.request.seq, 1 + first.length);
  assert.equal(trace.request.ack, 1 + firstReply.length);
  assert.equal(trace.response.ack, 1 + first.length + second.length);
  assert.deepEqual(httpBytes(trace.request), second);
  socket.destroy();
});

test('an empty message and broken JSON are both refused with 400 and still recorded', async () => {
  const socket = await connect();
  for (const body of ['{"message":"  "}', '{"message":']) {
    const reply = await exchange(socket, post(body));
    assert.match(reply.toString(), /^HTTP\/1\.1 400 /);
    assert.equal((await traceFor(reply)).request.bodyText, body);
  }
  socket.destroy();
});

test('the parts cover the whole frame, and each field sits inside its header', async () => {
  const socket = await connect();
  const trace = await traceFor(await exchange(socket, get()));
  for (const message of [trace.request, trace.response]) {
    const total = Object.values(message.parts).reduce((sum, part) => sum + part.length, 0);
    assert.equal(total, message.frame.length / 2);
    for (const [name, fields] of Object.entries(message.fields)) {
      for (const field of fields) {
        assert.ok(field.at[0] + field.at[1] <= message.parts[field.part ?? name].length, field.label);
      }
    }
  }
  socket.destroy();
});

test('data larger than one segment is reported as several', async () => {
  const socket = await connect();
  const sent = post(JSON.stringify({ message: 'x', padding: 'y'.repeat(2000) }));
  const trace = await traceFor(await exchange(socket, sent));
  assert.equal(trace.request.segments, 2);
  assert.equal(trace.request.totalLength, sent.length);
  assert.deepEqual(httpBytes(trace.request), sent.subarray(0, 1460));
  socket.destroy();
});
