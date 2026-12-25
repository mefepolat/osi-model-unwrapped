import { layerByNumber } from '../layers.js';
import Parcel from './Parcel.jsx';

const SIDES = { browser: 'Browser', server: 'Server' };

export default function Stage({ step }) {
  if (!step) {
    return (
      <section className="stage stage-empty">
        <h2>Pick a request above</h2>
        <p>
          The OSI model splits the work of sending data into seven layers. Going down, each layer wraps the data a little
          more. On the other side, each layer removes the wrapper that was meant for it.
        </p>
        <p>
          The server records the exact bytes your browser sends. You can then replay them one layer at a time and see who
          added what, and why.
        </p>
      </section>
    );
  }

  return (
    <section className="stage" aria-live="polite">
      <p className="where">
        {step.trip === 'request' ? 'Request' : 'Response'}
        {', '}
        {step.layer ? `${SIDES[step.side]} layer ${step.layer}: ${layerByNumber(step.layer).name}` : 'between the two'}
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
