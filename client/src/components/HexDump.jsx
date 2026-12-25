import { useMemo, useState } from 'react';
import { layerByNumber } from '../layers.js';

const ROW = 16;
const HEAD_ROWS = 6;
const TAIL_ROWS = 2;
const FRAME_ORDER = ['ethernet', 'ip', 'tcp', 'head', 'body', 'fcs'];
const PART_NAMES = { ethernet: 'Ethernet', ip: 'IP', tcp: 'TCP', head: 'HTTP text', body: 'Body', fcs: 'Check' };

export default function HexDump({ step, activeField }) {
  const [open, setOpen] = useState(false);
  const { frame, parts } = step.message;
  const ownPart = layerByNumber(step.layer).part;

  const cells = useMemo(
    () =>
      FRAME_ORDER.filter((part) => step.present.includes(part)).flatMap((part) => {
        const { start, length } = parts[part];
        return Array.from({ length }, (_, offset) => ({
          part,
          offset,
          value: parseInt(frame.slice((start + offset) * 2, (start + offset) * 2 + 2), 16),
        }));
      }),
    [frame, parts, step.present],
  );

  const rows = [];
  for (let i = 0; i < cells.length; i += ROW) rows.push({ start: i, cells: cells.slice(i, i + ROW) });

  // When closed, keep the end in view: Ethernet's check value sits there. Its 4
  // bytes can be split over two rows, so one row is not enough.
  const canClose = rows.length > HEAD_ROWS + TAIL_ROWS;
  const closed = canClose && !open;
  const head = closed ? rows.slice(0, HEAD_ROWS) : rows;
  const tail = closed ? rows.slice(-TAIL_ROWS) : [];

  function isActive(cell) {
    if (!activeField) return false;
    const [from, length] = activeField.at;
    return cell.part === (activeField.part ?? ownPart) && cell.offset >= from && cell.offset < from + length;
  }

  const renderRow = (row) => (
    <div className="hex-row" key={row.start}>
      <span className="hex-offset">{String(row.start).padStart(4, '0')}</span>
      <span className="hex-bytes">
        {row.cells.map((cell, i) => (
          <span key={i} data-part={cell.part} data-active={isActive(cell)}>
            {cell.value.toString(16).padStart(2, '0')}
          </span>
        ))}
      </span>
      <span className="hex-text" aria-hidden="true">
        {row.cells.map((cell, i) => (
          <span key={i} data-part={cell.part} data-active={isActive(cell)}>
            {cell.value >= 32 && cell.value < 127 ? String.fromCharCode(cell.value) : '·'}
          </span>
        ))}
      </span>
    </div>
  );

  return (
    <>
      <p className="hint">
        Point at a row in the table to find its bytes here. The HTTP text and body are the recorded bytes. The headers around
        them are rebuilt.
      </p>
      <ul className="hex-key">
        {FRAME_ORDER.filter((part) => step.present.includes(part) && parts[part].length > 0).map((part) => (
          <li key={part} data-part={part}>
            {PART_NAMES[part]}
          </li>
        ))}
      </ul>
      <div className="hex">
        {head.map(renderRow)}
        {canClose && (
          <button type="button" className="hex-toggle" onClick={() => setOpen(!open)}>
            {open ? 'Show fewer rows' : `Show ${rows.length - HEAD_ROWS - TAIL_ROWS} more rows`}
          </button>
        )}
        {tail.map(renderRow)}
      </div>
    </>
  );
}
