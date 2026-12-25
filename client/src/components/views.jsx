import { protocolName } from '../journey.hosted.js';
import { LAYERS, clientName, isProxied } from '../layers.js';

export function HttpText({ message }) {
  return (
    <div className="http">
      <p className="http-start">{message.startLine}</p>
      {message.headers.map(([name, value], i) => (
        <p key={i}>
          <span>{name}:</span> {value}
        </p>
      ))}
      <p className="http-blank">(empty line: the headers end here)</p>
      <p className="http-body">{message.bodyText || '(no body)'}</p>
    </div>
  );
}

const SAMPLE_SIZE = 12;
const toHex = (byte) => byte.toString(16).padStart(2, '0');
const toBits = (byte) => byte.toString(2).padStart(8, '0');

export function Encoding({ message, trace }) {
  const hasBody = message.bodyLength > 0;
  // Start at the first text value, which is more interesting than {"message":
  const valueStart = Math.max(message.bodyText.search(/(?<=:")/), 0);
  const text = hasBody ? message.bodyText.slice(valueStart) : message.startLine;
  const sample = [...text].slice(0, SAMPLE_SIZE);
  const encoder = new TextEncoder();

  return (
    <>
      <p className="hint">{hasBody ? 'A few characters from the body:' : 'The first characters of the request:'}</p>
      <table className="encoding">
        <thead>
          <tr>
            <th scope="col">Character</th>
            <th scope="col">Byte</th>
            <th scope="col">Bits</th>
          </tr>
        </thead>
        <tbody>
          {sample.map((character, i) => {
            const bytes = [...encoder.encode(character)];
            return (
              <tr key={i}>
                <td>{character === ' ' ? 'space' : character}</td>
                <td>{bytes.map(toHex).join(' ')}</td>
                <td>{bytes.map(toBits).join(' ')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="hint">
        {isProxied(trace)
          ? 'On the way from you to the host, someone listening in would see something like this (scrambled here with a throwaway key):'
          : 'With https, someone listening in would see something like this instead (scrambled here with a throwaway key):'}
      </p>
      <p className="scrambled">{message.encrypted.slice(0, 96).match(/../g).join(' ')}</p>
    </>
  );
}

export function Session({ trace, method, trip }) {
  const { connection } = trace;
  const name = clientName(trace);
  const skipped = connection.requestNumber - 1 - connection.earlierRequests.length;
  return (
    <ol className="session">
      <li>
        <b>Opened with a TCP handshake</b>
        <small>
          {name}: "Can we talk?" Server: "Yes, can you hear me?" {name}: "Yes."
        </small>
      </li>
      {skipped > 0 && (
        <li>
          {skipped} earlier {skipped === 1 ? 'request' : 'requests'}
          {isProxied(trace) && <small>These may be from other visitors, so they are not shown.</small>}
        </li>
      )}
      {connection.earlierRequests.map((request, i) => (
        <li key={i}>
          <code>{request}</code>
        </li>
      ))}
      <li data-current="true">
        <code>{method} /api/messages</code>
        <small>{trip === 'request' ? 'This is your request.' : 'This is your request, now being answered.'}</small>
      </li>
    </ol>
  );
}

const PREAMBLE = [0b01010101, 0b11010101];
const BIT_WIDTH = 10;
const WAVE_HEIGHT = 44;

export function Bits({ message }) {
  const frameBytes = message.frame.slice(0, 12).match(/../g).map((pair) => parseInt(pair, 16));
  const bytes = [...PREAMBLE, ...frameBytes];
  // Ethernet sends the lowest bit of each byte first.
  const bits = bytes.flatMap((byte) => Array.from({ length: 8 }, (_, i) => (byte >> i) & 1));
  const level = (bit) => (bit ? 6 : WAVE_HEIGHT - 6);
  const path = bits
    .map((bit, i) => `${i === 0 ? 'M' : 'L'}${i * BIT_WIDTH} ${level(bit)} L${(i + 1) * BIT_WIDTH} ${level(bit)}`)
    .join(' ');

  return (
    <div className="bits">
      <p className="hint">High is 1, low is 0. A real cable uses a more elaborate pattern, but the idea is the same.</p>
      <div className="wave">
        <svg
          viewBox={`0 0 ${bits.length * BIT_WIDTH} ${WAVE_HEIGHT + 34}`}
          role="img"
          aria-label={`Signal for the bits ${bits.join('')}`}
        >
          {bytes.map((byte, i) => (
            <g key={i} transform={`translate(${i * 8 * BIT_WIDTH} 0)`} data-part={i < 2 ? 'none' : 'ethernet'}>
              <rect className="wave-byte" width={8 * BIT_WIDTH - 2} height={WAVE_HEIGHT} rx="2" />
              <text x={4 * BIT_WIDTH - 1} y={WAVE_HEIGHT + 28} textAnchor="middle">
                {i < 2 ? 'sync' : toHex(byte)}
              </text>
            </g>
          ))}
          <path d={path} />
          {bits.map((bit, i) => (
            <text key={i} className="wave-bit" x={(i + 0.5) * BIT_WIDTH} y={WAVE_HEIGHT + 13} textAnchor="middle">
              {bit}
            </text>
          ))}
        </svg>
      </div>
      <p className="hint">
        The signal starts with a steady sync pattern, so the receiver can match its rhythm. Then comes the first part of the
        Ethernet header. Each byte is sent lowest bit first, so 02 travels as 01000000.
      </p>
    </div>
  );
}

const DEVICES = [
  { name: 'Cable or Wi-Fi', depth: 1, job: 'Carries the signal and reads nothing.' },
  { name: 'Switch', depth: 2, job: 'Reads the destination MAC and picks the right socket.' },
  { name: 'Router', depth: 3, job: 'Reads the destination IP, lowers "time to live" by one, and adds a new Ethernet header.' },
];

export function Hops({ trip, trace }) {
  const receiver =
    trip === 'request'
      ? { name: 'Server', depth: 7, job: 'Opens everything, down to your request.' }
      : { name: isProxied(trace) ? 'Proxy' : 'Your computer', depth: 7, job: 'Opens everything, down to the reply.' };
  return (
    <ol className="hops">
      {[...DEVICES, receiver].map(({ name, depth, job }) => (
        <li key={name}>
          <div className="hop-layers" role="img" aria-label={`Opens layers 1 to ${depth}`}>
            {LAYERS.map((layer) => (
              <span key={layer.number} data-part={layer.part ?? 'none'} data-open={layer.number <= depth}>
                {layer.number}
              </span>
            ))}
          </div>
          <div>
            <b>{name}</b>
            <p>{job}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Only on a host: the two separate connections between the visitor and Express. */
export function Route({ exchange }) {
  const { proxy, client, server } = exchange.trace;
  return (
    <ol className="route">
      <li>
        <b>Your browser</b>
        <small>{proxy.visitorIp}</small>
      </li>
      <li className="route-link">
        {protocolName(exchange.protocol)}
        {proxy.scheme === 'https' && ', encrypted'}
        <small>Not recorded by this app</small>
      </li>
      <li>
        <b>Host's proxy</b>
        <small>
          {client.ip}, port {client.port}
        </small>
      </li>
      <li className="route-link" data-recorded="true">
        HTTP/1.1, readable
        <small>Recorded. This is what you follow next.</small>
      </li>
      <li>
        <b>Express</b>
        <small>
          {server.ip}, port {server.port}
        </small>
      </li>
    </ol>
  );
}

export function Result({ data }) {
  const messages = data.messages ?? (data.saved ? [data.saved] : []);
  return (
    <div className="result">
      {data.error && <p className="error">{data.error}</p>}
      {messages.length > 0 && (
        <ul>
          {messages.map((message) => (
            <li key={message.id}>{message.text}</li>
          ))}
        </ul>
      )}
      <p className="hint">The same thing as a JavaScript object:</p>
      <pre>{JSON.stringify(data, null, 2)}</pre>
    </div>
  );
}
