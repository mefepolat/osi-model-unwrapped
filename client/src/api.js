const MESSAGES_URL = '/api/messages';

/** Sends the real request, then fetches the server's recording of it. */
export async function sendAndTrace(method, message) {
  const options = {
    method,
    cache: 'no-store',
    // Other projects on localhost may have set cookies. Keep them out of the recording.
    credentials: 'omit',
  };
  if (method === 'POST') {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify({ message });
  }

  const startedAt = performance.now();
  const response = await fetch(MESSAGES_URL, options);
  const data = await response.json();
  const tookMs = performance.now() - startedAt;

  const traceResponse = await fetch(`/api/traces/${response.headers.get('X-Trace-Id')}`);
  const trace = await traceResponse.json();
  if (!traceResponse.ok) throw new Error(trace.error);

  return { method, status: response.status, data, tookMs, trace };
}
