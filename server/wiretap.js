// Records the exact bytes that enter and leave the server on each TCP connection.
//
// Express only shows the parsed result (req.body, req.headers). To show what
// really travelled, we listen one level lower, on the socket itself.
//
// On a host, a proxy sends many visitors' requests over the same connection.
// Everything recorded here must therefore stay within one request.

import { performance } from 'node:perf_hooks';

const TAP = Symbol('wiretap');
const HISTORY_LIMIT = 6;

// Bytes past this are counted but not kept, so a huge upload can't fill the memory.
const MAX_RECORDED_BYTES = 64 * 1024;

function createRecorder() {
  let chunks = [];
  let kept = 0;
  let count = 0;
  return {
    add(chunk) {
      count += chunk.length;
      if (kept >= MAX_RECORDED_BYTES) return;
      // Copy, because a small slice would keep the whole original chunk in memory.
      const part = Buffer.from(chunk.subarray(0, MAX_RECORDED_BYTES - kept));
      chunks.push(part);
      kept += part.length;
    },
    /** Returns what was recorded and starts again from zero. */
    take() {
      const taken = { bytes: Buffer.concat(chunks), count };
      chunks = [];
      kept = 0;
      count = 0;
      return taken;
    },
  };
}

export function attachWiretap(server) {
  let connectionCount = 0;

  server.on('connection', (socket) => {
    const tap = {
      connectionId: ++connectionCount,
      openedAt: performance.now(),
      requestCount: 0,
      history: [],
      received: createRecorder(),
      sent: createRecorder(),
      // Totals from earlier requests on this connection. TCP numbers every byte,
      // so these give us the real relative sequence numbers.
      totalReceived: 0,
      totalSent: 0,
      stop,
    };
    socket[TAP] = tap;

    // prepend: run before Node's HTTP parser, so the bytes are saved before
    // the parser hands the request to Express.
    const onData = (chunk) => tap.received.add(chunk);
    socket.prependListener('data', onData);

    const originalWrite = socket.write;
    socket.write = function (chunk, encoding, callback) {
      const textEncoding = typeof encoding === 'string' ? encoding : 'utf8';
      tap.sent.add(typeof chunk === 'string' ? Buffer.from(chunk, textEncoding) : chunk);
      return originalWrite.call(this, chunk, encoding, callback);
    };

    function stop() {
      socket.off('data', onData);
      socket.write = originalWrite;
      delete socket[TAP];
    }
  });
}

/** Stop recording a socket that is no longer speaking HTTP (Vite's WebSocket). */
export function stopRecording(socket) {
  socket[TAP]?.stop();
}

/**
 * Express middleware. Calls onExchange once per request/response pair with the
 * raw bytes. It must run for every route, not just the API, because pages and
 * scripts share the same connections and their bytes have to be counted too.
 */
export function recordExchanges(onExchange) {
  return (req, res, next) => {
    const tap = req.socket[TAP];
    if (!tap) return next();

    const startedAt = performance.now();
    const requestNumber = ++tap.requestCount;
    const earlierRequests = [...tap.history];
    tap.history = [...tap.history, describeRequest(req)].slice(-HISTORY_LIMIT);

    const originalEnd = res.end;
    res.end = function (...args) {
      res.end = originalEnd;

      // Sometimes the answer goes out before the whole request has arrived. The
      // rest would then be recorded as the start of the next request, which may
      // be someone else's. Closing the connection makes that impossible.
      const unfinished = hasBody(req) && !req.complete;
      if (unfinished) {
        if (!res.headersSent) res.setHeader('Connection', 'close');
        res.once('finish', () => req.socket.destroySoon());
      }

      const result = originalEnd.apply(this, args);

      // Every write for this response has now been handed to the socket.
      const received = tap.received.take();
      const sent = tap.sent.take();

      onExchange({
        req,
        res,
        requestBytes: received.bytes,
        responseBytes: sent.bytes,
        handledInMs: performance.now() - startedAt,
        connection: {
          id: tap.connectionId,
          ageMs: startedAt - tap.openedAt,
          requestNumber,
          earlierRequests,
          bytesReceivedBefore: tap.totalReceived,
          bytesSentBefore: tap.totalSent,
        },
      });

      tap.totalReceived += received.count;
      tap.totalSent += sent.count;
      if (unfinished) tap.stop();
      return result;
    };

    next();
  };
}

function hasBody(req) {
  return Number(req.headers['content-length']) > 0 || req.headers['transfer-encoding'] !== undefined;
}

/** For the list of earlier requests. Knowing a trace's id is enough to open it, so the id is left out. */
function describeRequest(req) {
  const url = req.originalUrl.startsWith('/api/traces/') ? '/api/traces/...' : req.originalUrl;
  return `${req.method} ${url}`;
}
