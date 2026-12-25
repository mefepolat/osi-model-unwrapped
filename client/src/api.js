import { visitorId } from './visitor.js';

const MESSAGES_URL = '/api/messages';

/** Sends the real request, then fetches the server's recording of it. */
export async function sendAndTrace(method, message) {
  const options = {
    method,
    cache: 'no-store',
    // Other projects on localhost may have set cookies. Keep them out of the recording.
    credentials: 'omit',
    headers: { 'X-Visitor-Id': visitorId() },
  };
  if (method === 'POST') {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify({ message });
  }

  const startedAt = performance.now();
  const response = await fetch(MESSAGES_URL, options);
  const traceId = response.headers.get('X-Trace-Id');
  if (!traceId) {
    // Express always sends this header, so something in front of it answered.
    throw new Error('The host answered instead of Express. It may still be waking up. Try again in a minute.');
  }
  const data = await response.json();
  const tookMs = performance.now() - startedAt;

  const traceResponse = await fetch(`/api/traces/${traceId}`);
  const trace = await traceResponse.json();
  if (!traceResponse.ok) throw new Error(trace.error);

  // Which HTTP version the browser itself used. On a host, that is not what Express sees.
  const protocol = performance.getEntriesByName(response.url).at(-1)?.nextHopProtocol;

  return { method, status: response.status, data, tookMs, trace, protocol };
}
