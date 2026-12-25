import { useCallback, useEffect, useMemo, useState } from 'react';
import { sendAndTrace } from './api.js';
import { buildJourney } from './journey.js';
import { isProxied } from './layers.js';
import RequestBar from './components/RequestBar.jsx';
import Stack from './components/Stack.jsx';
import Stage from './components/Stage.jsx';
import Details from './components/Details.jsx';
import Player from './components/Player.jsx';

const PLAY_INTERVAL_MS = 5000;
const REPO_URL = 'https://github.com/mefepolat/osi-model-unwrapped';

export default function App() {
  const [exchange, setExchange] = useState(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  const journey = useMemo(() => (exchange ? buildJourney(exchange) : []), [exchange]);
  const step = journey[stepIndex] ?? null;
  const lastIndex = journey.length - 1;

  const goTo = useCallback(
    (index) => {
      setPlaying(false);
      setStepIndex(Math.min(Math.max(index, 0), Math.max(lastIndex, 0)));
    },
    [lastIndex],
  );

  async function send(method, message) {
    setSending(true);
    setError(null);
    setPlaying(false);
    try {
      setExchange(await sendAndTrace(method, message));
      setStepIndex(0);
    } catch (cause) {
      setExchange(null);
      // fetch throws a TypeError when no answer came back at all.
      setError(
        cause instanceof TypeError
          ? isProxied()
            ? 'No answer from the server. Check your internet connection, then try again in a minute.'
            : 'No answer from the server. Nothing is listening on its port, so the trip ended at layer 4. Check that "npm run dev" is still running.'
          : cause.message,
      );
    } finally {
      setSending(false);
    }
  }

  function togglePlay() {
    if (!playing && stepIndex === lastIndex) setStepIndex(0);
    setPlaying(!playing);
  }

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (stepIndex >= lastIndex) setPlaying(false);
      else setStepIndex(stepIndex + 1);
    }, PLAY_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [playing, stepIndex, lastIndex]);

  useEffect(() => {
    if (!exchange) return;
    function onKeyDown(event) {
      if (event.target.closest('input, textarea') || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'ArrowRight') goTo(stepIndex + 1);
      if (event.key === 'ArrowLeft') goTo(stepIndex - 1);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exchange, stepIndex, goTo]);

  function openLayer(side, layer) {
    const trip = step?.trip ?? 'request';
    goTo(journey.findIndex((item) => item.trip === trip && item.side === side && item.layer === layer));
  }

  return (
    <div className="page">
      <header className="masthead">
        <h1>OSI Model Unwrapped</h1>
        <p>
          Send one real request to the Express server, then follow the same bytes down through all seven layers, across the
          network, and back.
        </p>
      </header>

      {isProxied(exchange?.trace) && (
        <p className="hosted-note">
          This is the hosted copy. Other visitors can't see your messages, and they are deleted when the server restarts. To
          follow a request that starts in your own browser, <a href={REPO_URL}>run the app on your computer</a>.
        </p>
      )}

      <RequestBar onSend={send} sending={sending} exchange={exchange} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <main className="diagram">
        <Stack side="client" step={step} trace={exchange?.trace} onOpen={openLayer} />
        <Stage step={step} trace={exchange?.trace} />
        <Stack side="server" step={step} trace={exchange?.trace} onOpen={openLayer} />
        <button
          type="button"
          className="cable"
          data-active={step?.side === 'network'}
          disabled={!step}
          onClick={() => openLayer('network', null)}
        >
          <span>The network</span>
        </button>
      </main>

      {step && <Details key={step.id} step={step} exchange={exchange} />}
      {step && (
        <Player
          journey={journey}
          trace={exchange.trace}
          stepIndex={stepIndex}
          playing={playing}
          onGoTo={goTo}
          onTogglePlay={togglePlay}
        />
      )}
    </div>
  );
}
