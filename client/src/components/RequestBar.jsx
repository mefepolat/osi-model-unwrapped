import { useState } from 'react';
import { formatMs } from '../journey.js';

export default function RequestBar({ onSend, sending, exchange }) {
  const [message, setMessage] = useState('');

  function submitPost(event) {
    event.preventDefault();
    onSend('POST', message);
  }

  return (
    <section className="requests" aria-label="Requests">
      <div className="request">
        <div className="request-text">
          <code>GET /api/messages</code>
          <p>Ask the server for its latest messages.</p>
        </div>
        <button type="button" className="send" disabled={sending} onClick={() => onSend('GET')}>
          Send GET
        </button>
      </div>

      <form className="request" onSubmit={submitPost}>
        <div className="request-text">
          <label htmlFor="message">
            <code>POST /api/messages</code>
          </label>
          <input
            id="message"
            value={message}
            maxLength={120}
            autoComplete="off"
            placeholder="Type a message, or leave it empty to be refused"
            onChange={(event) => setMessage(event.target.value)}
          />
        </div>
        <button type="submit" className="send" disabled={sending}>
          Send POST
        </button>
      </form>

      <p className="outcome" role="status">
        {exchange && (
          <>
            <strong>{exchange.trace.response.startLine.replace('HTTP/1.1 ', '')}</strong> for your {exchange.method}, in{' '}
            {formatMs(exchange.tookMs)}. Below is that trip in slow motion.
          </>
        )}
      </p>
    </section>
  );
}
