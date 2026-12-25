import { LAYERS, layerCaption } from '../layers.js';

const TITLES = { browser: 'Your browser', server: 'Express server' };

export default function Stack({ side, step, trace, onOpen }) {
  const onThisSide = step?.side === side;
  return (
    <section className="stack" data-side={side} aria-label={`${TITLES[side]} layers`}>
      <h2>
        {TITLES[side]}
        {onThisSide && <span className="direction">{step.direction === 'down' ? 'wrapping ↓' : 'unwrapping ↑'}</span>}
      </h2>
      <ol>
        {LAYERS.map(({ number, name, part }) => {
          const active = onThisSide && step.layer === number;
          return (
            <li key={number}>
              <button
                type="button"
                className="layer"
                data-part={part ?? 'none'}
                data-active={active}
                aria-current={active ? 'step' : undefined}
                disabled={!step}
                onClick={() => onOpen(side, number)}
              >
                <span className="layer-number">{number}</span>
                <span className="layer-name">{name}</span>
                <span className="layer-caption">{layerCaption(side, number, trace)}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
