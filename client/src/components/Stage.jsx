import { clientName, layerByNumber } from '../layers.js';
import Parcel from './Parcel.jsx';

function whereIs({ side, layer }, trace) {
  if (side === 'visitor') return 'between you and the host';
  if (side === 'network') return 'between the two';
  return `${side === 'client' ? clientName(trace) : 'Server'} layer ${layer}: ${layerByNumber(layer).name}`;
}

export default function Stage({ step, trace }) {
  if (!step) {
    return (
      <section className="stage stage-empty">
        <h2>Pick a request above</h2>
        <p>
          The OSI model splits the work of sending data into seven layers. Going down, each layer wraps the data a little
          more. On the other side, each layer removes the wrapper that was meant for it.
        </p>
        <p>
          The server records the exact bytes it receives. You can then replay them one layer at a time and see who
          added what, and why.
        </p>
      </section>
    );
  }

  return (
    <section className="stage" aria-live="polite">
      <p className="where">
        {step.trip === 'request' ? 'Request' : 'Response'}, {whereIs(step, trace)}
      </p>
      <h2>{step.title}</h2>
      <p className="explanation">{step.text}</p>
      {step.code && <code className="snippet">{step.code}</code>}
      <Parcel step={step} />
      <p className="analogy">
        <strong>If it were a letter or a call:</strong> {step.analogy}
      </p>
    </section>
  );
}
