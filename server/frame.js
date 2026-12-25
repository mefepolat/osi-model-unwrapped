// Builds the TCP, IPv4 and Ethernet headers that would wrap a piece of data.
//
// The operating system adds these headers and never shows them to a program
// like ours. The formats are public standards though, so we can rebuild them
// from the values we do know (addresses, ports, byte counts).

export const TCP_HEADER_SIZE = 20;
export const IP_HEADER_SIZE = 20;
export const ETHERNET_HEADER_SIZE = 14;
export const FCS_SIZE = 4;

const PROTOCOL_TCP = 6;
const ETHERTYPE_IPV4 = 0x0800;

/** The checksum used by both IPv4 and TCP (RFC 1071). */
export function internetChecksum(buffer) {
  let sum = 0;
  for (let i = 0; i < buffer.length; i += 2) {
    sum += (buffer[i] << 8) | (buffer[i + 1] ?? 0);
  }
  while (sum > 0xffff) sum = (sum & 0xffff) + Math.floor(sum / 0x10000);
  return ~sum & 0xffff;
}

/** The CRC-32 that Ethernet puts at the end of each frame. */
export function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return ~crc >>> 0;
}

export const ipToBytes = (ip) => Buffer.from(ip.split('.').map(Number));
export const macToBytes = (mac) => Buffer.from(mac.split(':').map((part) => parseInt(part, 16)));

export function buildTcpHeader({ sourceIp, targetIp, sourcePort, targetPort, seq, ack, window, payload }) {
  const header = Buffer.alloc(TCP_HEADER_SIZE);
  header.writeUInt16BE(sourcePort, 0);
  header.writeUInt16BE(targetPort, 2);
  header.writeUInt32BE(seq >>> 0, 4);
  header.writeUInt32BE(ack >>> 0, 8);
  header[12] = (TCP_HEADER_SIZE / 4) << 4;
  header[13] = 0x18; // flags: PSH + ACK
  header.writeUInt16BE(window, 14);

  // TCP's checksum also covers a few IP values, so a packet delivered to the
  // wrong computer is noticed.
  const pseudoHeader = Buffer.alloc(12);
  ipToBytes(sourceIp).copy(pseudoHeader, 0);
  ipToBytes(targetIp).copy(pseudoHeader, 4);
  pseudoHeader[9] = PROTOCOL_TCP;
  pseudoHeader.writeUInt16BE(TCP_HEADER_SIZE + payload.length, 10);
  header.writeUInt16BE(internetChecksum(Buffer.concat([pseudoHeader, header, payload])), 16);
  return header;
}

export function buildIpHeader({ sourceIp, targetIp, ttl, id, payloadLength }) {
  const header = Buffer.alloc(IP_HEADER_SIZE);
  header[0] = 0x45; // version 4, header is 5 x 4 bytes
  header.writeUInt16BE(IP_HEADER_SIZE + payloadLength, 2);
  header.writeUInt16BE(id & 0xffff, 4);
  header.writeUInt16BE(0x4000, 6); // "don't fragment"
  header[8] = ttl;
  header[9] = PROTOCOL_TCP;
  ipToBytes(sourceIp).copy(header, 12);
  ipToBytes(targetIp).copy(header, 16);
  header.writeUInt16BE(internetChecksum(header), 10);
  return header;
}

export function buildEthernetHeader({ sourceMac, targetMac }) {
  const type = Buffer.alloc(2);
  type.writeUInt16BE(ETHERTYPE_IPV4);
  return Buffer.concat([macToBytes(targetMac), macToBytes(sourceMac), type]);
}

export function buildFcs(frameWithoutFcs) {
  const fcs = Buffer.alloc(FCS_SIZE);
  fcs.writeUInt32LE(crc32(frameWithoutFcs));
  return fcs;
}
