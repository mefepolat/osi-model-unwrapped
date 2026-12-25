// Turns one recorded request/response into a description the page can draw.
//
// Every field says where its value comes from:
//   measured: true   seen by this program (the socket, the bytes, the clock)
//   measured: false  rebuilt from the standards, because the operating system
//                    or the network card handles it out of our sight

import { createCipheriv, randomBytes } from 'node:crypto';
import {
  ETHERNET_HEADER_SIZE,
  IP_HEADER_SIZE,
  TCP_HEADER_SIZE,
  buildEthernetHeader,
  buildFcs,
  buildIpHeader,
  buildTcpHeader,
} from './frame.js';

// The most data one TCP segment carries over normal Ethernet (1500 - 20 - 20).
const MAX_SEGMENT_SIZE = 1460;
const RECEIVE_WINDOW = 65535;
const DEFAULT_TTL = process.platform === 'win32' ? 128 : 64;

// Localhost traffic never reaches a network card, and a host does not reveal its
// hardware, so there are no real MAC addresses to show. The 02: prefix marks
// these as made-up, local-only ones.
const CLIENT_MAC = '02:00:00:aa:aa:01';
const SERVER_MAC = '02:00:00:bb:bb:02';

// Headers that hosting companies are known to add. Browsers never send these.
const HOST_HEADERS =
  /^(x-forwarded-|x-real-ip$|x-request-|x-render-|forwarded$|via$|true-client-ip$|cf-|cdn-loop$|rndr-|render-|fly-|x-amzn-)/i;

const hex = (number, digits) => `0x${number.toString(16).padStart(digits, '0')}`;

export function buildTrace({ id, exchange }) {
  const { req, requestBytes, responseBytes, handledInMs, connection } = exchange;
  // Whoever opened the connection: the browser itself, or a host's proxy.
  const client = { ip: plainIpv4(req.socket.remoteAddress), port: req.socket.remotePort, mac: CLIENT_MAC };
  const server = { ip: plainIpv4(req.socket.localAddress), port: req.socket.localPort, mac: SERVER_MAC };

  // Relative sequence numbers, counted from 1 the way Wireshark shows them.
  const requestSeq = 1 + connection.bytesReceivedBefore;
  const responseSeq = 1 + connection.bytesSentBefore;

  const request = describeMessage({ bytes: requestBytes, from: client, to: server, seq: requestSeq, ack: responseSeq });
  const proxy = describeProxy(req, request.headers);

  return {
    id,
    handledInMs,
    proxy,
    pid: process.pid,
    connection: {
      id: connection.id,
      ageMs: connection.ageMs,
      requestNumber: connection.requestNumber,
      // A proxy's connection carries other visitors' requests too.
      earlierRequests: proxy ? [] : connection.earlierRequests,
    },
    client,
    server,
    request,
    response: describeMessage({
      bytes: responseBytes,
      from: server,
      to: client,
      seq: responseSeq,
      ack: requestSeq + requestBytes.length,
    }),
  };
}

/** Hosts put a proxy in front of the app. It reports the visitor's address in a header. */
function describeProxy(req, headers) {
  const forwardedFor = req.get('X-Forwarded-For');
  if (!forwardedFor) return null;
  const first = (value) => value?.split(',')[0].trim();
  return {
    visitorIp: first(forwardedFor),
    scheme: first(req.get('X-Forwarded-Proto')) ?? null,
    addedHeaders: headers.map(([name]) => name).filter((name) => HOST_HEADERS.test(name)),
  };
}

export function plainIpv4(address) {
  return address.replace(/^::ffff:/, '');
}

export function describeMessage({ bytes, from, to, seq, ack }) {
  const http = splitHttp(bytes);
  const payload = bytes.subarray(0, MAX_SEGMENT_SIZE);

  const tcp = buildTcpHeader({
    sourceIp: from.ip,
    targetIp: to.ip,
    sourcePort: from.port,
    targetPort: to.port,
    seq,
    ack,
    window: RECEIVE_WINDOW,
    payload,
  });
  const ip = buildIpHeader({
    sourceIp: from.ip,
    targetIp: to.ip,
    ttl: DEFAULT_TTL,
    id: seq,
    payloadLength: tcp.length + payload.length,
  });
  const ethernet = buildEthernetHeader({ sourceMac: from.mac, targetMac: to.mac });
  const unsealed = Buffer.concat([ethernet, ip, tcp, payload]);
  const fcs = buildFcs(unsealed);
  const frame = Buffer.concat([unsealed, fcs]);

  const headInFrame = Math.min(http.headLength, payload.length);
  return {
    startLine: http.startLine,
    headers: http.headers,
    headText: http.headText,
    bodyText: http.bodyText,
    headLength: http.headLength,
    bodyLength: http.bodyLength,
    totalLength: bytes.length,
    segments: Math.ceil(bytes.length / MAX_SEGMENT_SIZE),
    seq,
    ack,
    ttl: DEFAULT_TTL,
    fcs: hex(fcs.readUInt32LE(), 8),
    encrypted: encryptPreview(http.bodyLength > 0 ? Buffer.from(http.bodyText) : Buffer.from(http.startLine)),
    frame: frame.toString('hex'),
    parts: partRanges([
      ['ethernet', ETHERNET_HEADER_SIZE],
      ['ip', IP_HEADER_SIZE],
      ['tcp', TCP_HEADER_SIZE],
      ['head', headInFrame],
      ['body', payload.length - headInFrame],
      ['fcs', fcs.length],
    ]),
    fields: {
      tcp: tcpFields({ header: tcp, from, to, seq, ack }),
      ip: ipFields({ header: ip, from, to }),
      ethernet: ethernetFields({ from, to, fcs }),
    },
  };
}

function splitHttp(bytes) {
  const blankLine = bytes.indexOf('\r\n\r\n');
  const headLength = blankLine === -1 ? bytes.length : blankLine + 4;
  const headText = bytes.subarray(0, headLength).toString('latin1');
  const [startLine, ...headerLines] = headText.trimEnd().split('\r\n');
  const body = bytes.subarray(headLength);
  return {
    headText,
    startLine,
    headers: headerLines.map((line) => {
      const colon = line.indexOf(':');
      return [line.slice(0, colon), line.slice(colon + 1).trim()];
    }),
    headLength,
    bodyText: body.toString('utf8'),
    bodyLength: body.length,
  };
}

/** [['ip', 20], ...] becomes { ip: { start, length }, ... } */
function partRanges(sizes) {
  let start = 0;
  const ranges = {};
  for (const [name, length] of sizes) {
    ranges[name] = { start, length };
    start += length;
  }
  return ranges;
}

/** What an eavesdropper would see if this were https. Uses a throwaway key. */
function encryptPreview(bytes) {
  const cipher = createCipheriv('aes-128-gcm', randomBytes(16), randomBytes(12));
  return Buffer.concat([cipher.update(bytes), cipher.final()]).toString('hex');
}

// "at" is [offset, length] inside the header, so the page can point at the bytes.

function tcpFields({ header, from, to, seq, ack }) {
  return [
    { label: 'Source port', value: String(from.port), at: [0, 2], measured: true, note: 'Which program sent this' },
    { label: 'Destination port', value: String(to.port), at: [2, 2], measured: true, note: 'Which program should get it' },
    { label: 'Sequence number', value: String(seq), at: [4, 4], measured: true, note: 'Position of the first byte in this conversation' },
    { label: 'Acknowledgement', value: String(ack), at: [8, 4], measured: true, note: 'The next byte the sender expects back' },
    { label: 'Flags', value: 'PSH, ACK', at: [13, 1], measured: false, note: 'Deliver now, and confirm what arrived' },
    { label: 'Window', value: String(RECEIVE_WINDOW), at: [14, 2], measured: false, note: 'How many bytes the sender can accept' },
    { label: 'Checksum', value: hex(header.readUInt16BE(16), 4), at: [16, 2], measured: false, note: 'Reveals damaged bytes' },
  ];
}

function ipFields({ header, from, to }) {
  return [
    { label: 'Source address', value: from.ip, at: [12, 4], measured: true, note: 'Which computer sent this' },
    { label: 'Destination address', value: to.ip, at: [16, 4], measured: true, note: 'Which computer should get it' },
    { label: 'Protocol', value: '6 (TCP)', at: [9, 1], measured: true, note: 'What is inside this packet' },
    { label: 'Total length', value: `${header.readUInt16BE(2)} bytes`, at: [2, 2], measured: false, note: 'Header plus everything inside' },
    { label: 'Time to live', value: String(header[8]), at: [8, 1], measured: false, note: 'Routers it may still pass before being dropped' },
    { label: 'Header checksum', value: hex(header.readUInt16BE(10), 4), at: [10, 2], measured: false, note: 'Reveals a damaged header' },
  ];
}

function ethernetFields({ from, to, fcs }) {
  return [
    { label: 'Destination MAC', value: to.mac, at: [0, 6], measured: false, note: 'The next device on this cable or Wi-Fi' },
    { label: 'Source MAC', value: from.mac, at: [6, 6], measured: false, note: 'The device that just sent it' },
    { label: 'Type', value: '0x0800 (IPv4)', at: [12, 2], measured: false, note: 'What is inside this frame' },
    { label: 'Frame check (FCS)', value: hex(fcs.readUInt32LE(), 8), part: 'fcs', at: [0, 4], measured: false, note: 'Sits at the very end, reveals damage' },
  ];
}
