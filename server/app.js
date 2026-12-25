import http from 'node:http';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { createMessageStore } from './messages.js';
import { attachWiretap, recordExchanges } from './wiretap.js';
import { buildTrace } from './trace.js';

const MESSAGE_MAX_LENGTH = 120;
const TRACES_KEPT = 500;
// The page fetches a recording right after its request, so it is not needed for long.
const TRACE_LIFETIME_MS = 60_000;

export function createServer() {
  const app = express();
  const server = http.createServer(app);
  const traces = new Map();
  const messages = createMessageStore();

  attachWiretap(server);

  // Without this, a repeated GET could be answered "304 Not Modified" with an
  // empty body, which would leave nothing to look at.
  app.set('etag', false);

  app.use(
    recordExchanges((exchange) => {
      const id = exchange.res.getHeader('X-Trace-Id');
      if (!id) return;
      traces.set(id, buildTrace({ id, exchange }));
      if (traces.size > TRACES_KEPT) traces.delete(traces.keys().next().value);
      setTimeout(() => traces.delete(id), TRACE_LIFETIME_MS).unref();
    }),
  );

  // Replies are personal. No cache between here and the browser may keep them.
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  // Requests to /api/messages are the ones the page replays.
  app.use('/api/messages', (req, res, next) => {
    res.set('X-Trace-Id', randomUUID());
    next();
  });

  app.use(express.json({ limit: '10kb' }));

  app.get('/api/messages', (req, res) => {
    res.json({ messages: messages.list(req.get('X-Visitor-Id')) });
  });

  app.post('/api/messages', (req, res) => {
    const text = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!text) {
      return res.status(400).json({ error: 'The message is empty.' });
    }
    if (text.length > MESSAGE_MAX_LENGTH) {
      return res.status(400).json({ error: `Keep the message under ${MESSAGE_MAX_LENGTH} characters.` });
    }
    res.status(201).json({ saved: messages.add(req.get('X-Visitor-Id'), text) });
  });

  app.get('/api/traces/:id', (req, res) => {
    const trace = traces.get(req.params.id);
    if (!trace) return res.status(404).json({ error: 'That recording is gone. Send the request again.' });
    res.json(trace);
  });

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'No such API route.' });
  });

  app.use('/api', (error, req, res, next) => {
    const status = error.status ?? 500;
    if (status >= 500) console.error(error);
    res.status(status).json({ error: status >= 500 ? 'The server hit an error.' : 'The request could not be read.' });
  });

  return { app, server };
}
