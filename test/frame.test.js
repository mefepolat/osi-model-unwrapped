import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFcs, buildIpHeader, buildTcpHeader, crc32, internetChecksum, ipToBytes } from '../server/frame.js';

test('IPv4 checksum matches a known header', () => {
  // Example header with its checksum field (b861) set to zero.
  const header = Buffer.from('450000730000400040110000c0a80001c0a800c7', 'hex');
  assert.equal(internetChecksum(header), 0xb861);
});

test('CRC-32 matches the standard check value', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
});

test('a finished IPv4 header verifies to zero, as a receiver would check it', () => {
  const header = buildIpHeader({ sourceIp: '127.0.0.1', targetIp: '192.168.1.20', ttl: 128, id: 7, payloadLength: 99 });
  assert.equal(internetChecksum(header), 0);
  assert.equal(header.readUInt16BE(2), 119);
});

test('a finished TCP segment verifies to zero, for odd and even payloads', () => {
  for (const text of ['even', 'odd!!']) {
    const payload = Buffer.from(text);
    const header = buildTcpHeader({
      sourceIp: '10.0.0.1',
      targetIp: '10.0.0.2',
      sourcePort: 51000,
      targetPort: 3000,
      seq: 1,
      ack: 1,
      window: 65535,
      payload,
    });
    const pseudoHeader = Buffer.concat([
      ipToBytes('10.0.0.1'),
      ipToBytes('10.0.0.2'),
      Buffer.from([0, 6, 0, header.length + payload.length]),
    ]);
    assert.equal(internetChecksum(Buffer.concat([pseudoHeader, header, payload])), 0);
  }
});

test('the frame check sequence changes when one bit is damaged', () => {
  const frame = Buffer.from('some frame');
  const before = buildFcs(frame);
  frame[3] ^= 1;
  assert.notDeepEqual(buildFcs(frame), before);
});
