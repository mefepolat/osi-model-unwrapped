// "part" is the piece of the packet a layer is responsible for. Layers 5 and 1
// add no header of their own.
export const LAYERS = [
  { number: 7, name: 'Application', part: 'head' },
  { number: 6, name: 'Presentation', part: 'body' },
  { number: 5, name: 'Session', part: null },
  { number: 4, name: 'Transport', part: 'tcp' },
  { number: 3, name: 'Network', part: 'ip' },
  { number: 2, name: 'Data link', part: 'ethernet' },
  { number: 1, name: 'Physical', part: null },
];

/** Before the first request there is no recording yet, so go by the address of this page. */
const onLocalPage = ['127.0.0.1', 'localhost'].includes(location.hostname);
export const isProxied = (trace) => (trace ? Boolean(trace.proxy) : !onLocalPage);

/** The left side is the browser, unless a host's proxy stands in between. */
export const clientName = (trace) => (isProxied(trace) ? 'Proxy' : 'Browser');

export const layerByNumber = (number) => LAYERS.find((layer) => layer.number === number);

/** What each layer is, in terms of things on this computer. */
export function layerCaption(side, number, trace) {
  const isClient = side === 'client';
  const proxied = isProxied(trace);
  const captions = {
    7: isClient ? (proxied ? 'Forwards requests' : 'React, fetch()') : 'Express route',
    6: isClient ? (proxied ? 'Removes https' : 'JSON to bytes') : 'express.json()',
    5: trace ? `Connection ${trace.connection.id}` : 'Connection',
    4: trace ? `Port ${trace[side].port}` : 'TCP port',
    3: trace ? trace[side].ip : 'IP address',
    2: 'MAC address',
    1: proxied ? 'Cable' : 'Cable or Wi-Fi',
  };
  return captions[number];
}
