export function formatMs(ms) {
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)} s`;
  return ms < 10 ? `${ms.toFixed(1)} ms` : `${Math.round(ms)} ms`;
}

export const bytesLabel = (count) => `${count.toLocaleString('en')} ${count === 1 ? 'byte' : 'bytes'}`;
