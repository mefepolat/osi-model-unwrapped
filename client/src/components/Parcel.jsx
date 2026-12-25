import { bytesLabel } from '../journey.js';

// Outermost first. Every wrapper stays in the page, even when it is not part of
// the packet yet, so that it can slide in and out.
const WRAPPERS = [
  { part: 'ethernet', name: 'Ethernet', trailer: 'fcs' },
  { part: 'ip', name: 'IP' },
  { part: 'tcp', name: 'TCP' },
  { part: 'head', name: 'HTTP' },
];

function stateOf(step, part) {
  if (step.added.includes(part)) return 'added';
  if (step.opened.includes(part)) return 'opened';
  return step.present.includes(part) ? 'present' : 'absent';
}

export default function Parcel({ step }) {
  const { parts, bodyText } = step.message;
  const total = step.present.reduce((sum, part) => sum + parts[part].length, 0);

  const body = (
    <div className="core" data-empty={parts.body.length === 0}>
      <span className="core-text">{parts.body.length > 0 ? bodyText : 'No body'}</span>
      {parts.body.length > 0 && <small>{bytesLabel(parts.body.length)}</small>}
    </div>
  );

  const nested = WRAPPERS.reduceRight((inner, { part, name, trailer }) => {
    const state = stateOf(step, part);
    return (
      <div className="wrapper" data-part={part} data-state={state}>
        <div className="wrapper-label" aria-hidden={state === 'absent'}>
          <b>{name}</b>
          <small>{bytesLabel(parts[part].length)}</small>
        </div>
        {inner}
        {trailer && (
          <div className="wrapper-label" aria-hidden={state === 'absent'}>
            <b>Check</b>
            <small>{bytesLabel(parts[trailer].length)}</small>
          </div>
        )}
      </div>
    );
  }, body);

  return (
    <figure className="parcel">
      {nested}
      <figcaption>
        <span>{bytesLabel(total)} in total</span>
        <span>{step.change}</span>
      </figcaption>
    </figure>
  );
}
