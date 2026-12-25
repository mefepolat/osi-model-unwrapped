const SIDE_NAMES = { browser: 'Browser', network: 'Net', server: 'Server' };

/** Splits the journey into runs of steps on the same trip and side. */
function groupSteps(journey) {
  const groups = [];
  journey.forEach((step, index) => {
    const current = groups.at(-1);
    if (current?.trip === step.trip && current.side === step.side) current.indexes.push(index);
    else groups.push({ trip: step.trip, side: step.side, indexes: [index] });
  });
  return groups;
}

export default function Player({ journey, stepIndex, playing, onGoTo, onTogglePlay }) {
  const groups = groupSteps(journey);
  return (
    <nav className="player" aria-label="Steps">
      <div className="player-buttons">
        <button type="button" onClick={() => onGoTo(stepIndex - 1)} disabled={stepIndex === 0}>
          Back
        </button>
        <button type="button" onClick={onTogglePlay} aria-pressed={playing}>
          {playing ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => onGoTo(stepIndex + 1)}
          disabled={stepIndex === journey.length - 1}
        >
          Next
        </button>
      </div>

      <div className="track">
        {['request', 'response'].map((trip) => (
          <div className="track-trip" key={trip}>
            <button type="button" className="track-title" onClick={() => onGoTo(trip === 'request' ? 0 : journey.length / 2)}>
              {trip === 'request' ? 'Request' : 'Response'}
            </button>
            <div className="track-groups">
              {groups
                .filter((group) => group.trip === trip)
                .map((group) => (
                  <div className="track-group" key={group.side} style={{ flexGrow: group.indexes.length }}>
                    <div className="track-steps">
                      {group.indexes.map((index) => (
                        <button
                          type="button"
                          key={index}
                          data-state={index === stepIndex ? 'current' : index < stepIndex ? 'done' : 'ahead'}
                          aria-label={`Step ${index + 1}: ${journey[index].title}`}
                          aria-current={index === stepIndex ? 'step' : undefined}
                          title={journey[index].title}
                          onClick={() => onGoTo(index)}
                        />
                      ))}
                    </div>
                    <span>{SIDE_NAMES[group.side]}</span>
                  </div>
                ))}
            </div>
          </div>
        ))}
      </div>

      <p className="count">
        {stepIndex + 1} of {journey.length}
      </p>
    </nav>
  );
}
