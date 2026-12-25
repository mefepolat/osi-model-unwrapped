import { useState } from 'react';
import HexDump from './HexDump.jsx';
import { Bits, Encoding, Hops, HttpText, Result, Route, Session } from './views.jsx';

const VIEW_TITLES = {
  http: 'The actual text',
  encoding: 'Characters as numbers',
  session: 'This connection so far',
  bytes: 'The packet, byte by byte',
  bits: 'The start of the signal',
  hops: 'How far each device looks inside',
  route: 'Who talks to whom',
  result: 'What React received',
};

export default function Details({ step, exchange }) {
  const [activeField, setActiveField] = useState(null);
  const pointsAtBytes = step.view === 'bytes';

  return (
    <section className="details" data-wide={step.view === 'hops'}>
      {step.view !== 'hops' && (
        <div className="panel">
          <h3>{step.layer ? 'What this layer knows' : 'What we know about this part'}</h3>
          <Fields fields={step.fields} active={activeField} onActivate={pointsAtBytes ? setActiveField : null} />
          <p className="legend">
            <Source measured />: seen by this app. <Source measured={false} />: worked out from the network standards, because
            your system hides it.
          </p>
        </div>
      )}
      <div className="panel">
        <h3>{VIEW_TITLES[step.view]}</h3>
        <View step={step} exchange={exchange} activeField={activeField} />
      </div>
      {(step.aside || step.tryIt) && (
        <div className="notes">
          {step.tryIt && (
            <p>
              <strong>See it yourself.</strong> {step.tryIt}
            </p>
          )}
          {step.aside && (
            <p>
              <strong>Good to know.</strong> {step.aside}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function View({ step, exchange, activeField }) {
  switch (step.view) {
    case 'http':
      return <HttpText message={step.message} />;
    case 'encoding':
      return <Encoding message={step.message} trace={exchange.trace} />;
    case 'session':
      return <Session trace={exchange.trace} method={exchange.method} trip={step.trip} />;
    case 'bits':
      return <Bits message={step.message} />;
    case 'hops':
      return <Hops trip={step.trip} trace={exchange.trace} />;
    case 'route':
      return <Route exchange={exchange} />;
    case 'result':
      return <Result data={exchange.data} />;
    default:
      return <HexDump step={step} activeField={activeField} />;
  }
}

function Fields({ fields, active, onActivate }) {
  return (
    <table className="fields" data-interactive={Boolean(onActivate)}>
      <tbody>
        {fields.map((field) => (
          <tr
            key={field.label}
            data-active={active === field}
            tabIndex={onActivate ? 0 : undefined}
            onMouseEnter={() => onActivate?.(field)}
            onMouseLeave={() => onActivate?.(null)}
            onFocus={() => onActivate?.(field)}
            onBlur={() => onActivate?.(null)}
          >
            <th scope="row">
              {field.label}
              <small>{field.note}</small>
            </th>
            <td>
              <code>{field.value}</code>
              <Source measured={field.measured} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Source({ measured }) {
  return (
    <span className="source" data-measured={measured}>
      {measured ? 'Measured' : 'Rebuilt'}
    </span>
  );
}
