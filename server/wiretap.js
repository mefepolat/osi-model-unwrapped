// Records the exact bytes that enter and leave the server on each TCP connection.
//
// Express only shows the parsed result (req.body, req.headers). To show what
// really travelled, we listen one level lower, on the socket itself.

import { performance } from 'node:perf_hooks';

const TAP = Symbol('wiretap');
const HISTORY_LIMIT = 6;

export function attachWiretap(server) {
  let connectionCount = 0;

  server.on('connection', (socket) => {
    const tap = {
      connectionId: ++connectionCount,
      openedAt: performance.now(),
      requestCount: 0,
      history: [],
      received: [],
      sent: [],
      // Totals from earlier requests on this connection. TCP numbers every byte,
      // so these give us the real relative sequence numbers.
      totalReceived: 0,
      totalSent: 0,
      stop,
    };
    socket[TAP] = tap;

    // prepend: run before Node's HTTP parser, so the bytes are saved before
    // the parser hands the request to Express.
    const onData = (chunk) => tap.received.push(chunk);
    socket.prependListener('data', onData);

    const originalWrite = socket.write;
    socket.write = function (chunk, encoding, callback) {
      const textEncoding = typeof encoding === 'string' ? encoding : 'utf8';
      tap.sent.push(typeof chunk === 'string' ? Buffer.from(chunk, textEncoding) : Buffer.from(chunk));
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
    tap.history = [...tap.history, `${req.method} ${req.originalUrl}`].slice(-HISTORY_LIMIT);

    const originalEnd = res.end;
    res.end = function (...args) {
      const result = originalEnd.apply(this, args);
      res.end = originalEnd;

      // Every write for this response has now been handed to the socket.
      const requestBytes = Buffer.concat(tap.received);
      const responseBytes = Buffer.concat(tap.sent);

      onExchange({
        req,
        res,
        requestBytes,
        responseBytes,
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

      tap.totalReceived += requestBytes.length;
      tap.totalSent += responseBytes.length;
      tap.received = [];
      tap.sent = [];
      return result;
    };

    next();
  };
}
