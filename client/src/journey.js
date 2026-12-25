// Turns one recorded exchange into the steps the page walks through: down the
// sender's layers, across the network, up the receiver's layers, once for the
// request and once for the response. That makes 30 steps. On a host there are 32,
// because the browser reaches Express through a proxy (see journey.hosted.js).

import { bytesLabel, formatMs } from './format.js';
import { HOSTED_COPY, protocolName } from './journey.hosted.js';
import { layerByNumber } from './layers.js';

const DOWN = [7, 6, 5, 4, 3, 2, 1];
const UP = [1, 2, 3, 4, 5, 6, 7];

export function buildJourney(exchange) {
  const context = makeContext(exchange);
  const relay = (trip) => (context.proxied ? [makeRelayStep(context, trip)] : []);
  return [
    ...relay('request'),
    ...DOWN.map((layer) => makeStep(context, 'request', 'client', 'down', layer)),
    makeStep(context, 'request', 'network', 'across', null),
    ...UP.map((layer) => makeStep(context, 'request', 'server', 'up', layer)),
    ...DOWN.map((layer) => makeStep(context, 'response', 'server', 'down', layer)),
    makeStep(context, 'response', 'network', 'across', null),
    ...UP.map((layer) => makeStep(context, 'response', 'client', 'up', layer)),
    ...relay('response'),
  ];
}

function makeContext({ method, status, tookMs, trace, protocol }) {
  const proxied = Boolean(trace.proxy);
  return {
    method,
    status,
    tookMs,
    trace,
    protocol,
    proxied,
    // Some hosts run the last piece of their proxy on the same machine as Express.
    sameComputer: trace.client.ip === trace.server.ip,
    stepCount: proxied ? 32 : 30,
    isPost: method === 'POST',
    failed: status >= 400,
    reused: trace.connection.requestNumber > 1,
  };
}

function makeStep(context, trip, side, direction, layerNumber) {
  const key = layerNumber ? `${direction}${layerNumber}` : 'across';
  const message = context.trace[trip];
  return {
    id: `${trip}-${key}`,
    trip,
    side,
    direction,
    layer: layerNumber,
    message,
    ...packetState(direction, layerNumber),
    change: describeChange(direction, layerNumber, message),
    fields: fieldsFor(context, trip, layerNumber, message),
    ...COPY[trip][key](context, message),
    ...(context.proxied ? HOSTED_COPY[trip][key]?.(context, message) : {}),
  };
}

/** Only on a host: the part between the visitor's browser and the proxy, which Express can't record. */
function makeRelayStep(context, trip) {
  const { trace, protocol } = context;
  const { visitorIp, scheme, addedHeaders } = trace.proxy;
  return {
    id: `${trip}-relay`,
    trip,
    side: 'visitor',
    direction: null,
    layer: null,
    message: trace[trip],
    ...packetState(null, 7),
    change: trip === 'request' ? 'As Express will receive it' : 'As Express sent it',
    fields:
      trip === 'request'
        ? [
            measured('Your address', visitorIp, 'As the host saw it'),
            measured('Your browser used', protocolName(protocol), 'To talk to the host'),
            measured('Encryption', scheme === 'https' ? 'https' : 'none', 'Between you and the host'),
            measured('Headers from the host', String(addedHeaders.length), addedHeaders.join(', ')),
          ]
        : fieldsFor(context, trip, 7, trace[trip]),
    ...HOSTED_COPY[trip].relay(context),
  };
}

/** Which wrappers are around the data at this step, and which one is changing. */
function packetState(direction, layerNumber) {
  const depth = layerNumber ?? 1;
  const present = ['head', 'body'];
  if (depth <= 4) present.push('tcp');
  if (depth <= 3) present.push('ip');
  if (depth <= 2) present.push('ethernet', 'fcs');

  const own = { 4: ['tcp'], 3: ['ip'], 2: ['ethernet', 'fcs'] }[layerNumber] ?? [];
  return {
    present,
    added: direction === 'down' ? own : [],
    opened: direction === 'up' ? own : [],
  };
}

function describeChange(direction, layerNumber, message) {
  if (layerNumber === 7) {
    return `${bytesLabel(message.headLength)} of HTTP text ${direction === 'down' ? 'written' : 'read'}`;
  }
  if (layerNumber === 6 && message.bodyLength > 0) {
    return `${bytesLabel(message.bodyLength)} of body ${direction === 'down' ? 'encoded' : 'decoded'}`;
  }
  if (![4, 3, 2].includes(layerNumber)) return 'Nothing added or removed here';

  const { part } = layerByNumber(layerNumber);
  const size = message.parts[part].length + (part === 'ethernet' ? message.parts.fcs.length : 0);
  return direction === 'down' ? `${bytesLabel(size)} added` : `${bytesLabel(size)} read and removed`;
}

const measured = (label, value, note) => ({ label, value, note, measured: true });
const rebuilt = (label, value, note) => ({ label, value, note, measured: false });

function fieldsFor({ trace, tookMs, proxied }, trip, layerNumber, message) {
  const header = (name) => message.headers.find(([key]) => key.toLowerCase() === name)?.[1];

  switch (layerNumber) {
    case 7: {
      const [first, second, ...rest] = message.startLine.split(' ');
      const lines =
        trip === 'request'
          ? [
              measured('Method', first, first === 'GET' ? 'Give me something' : 'Take this'),
              measured('Path', second, 'Which thing on the server'),
              measured('Host', header('host'), 'Which site, if one server runs many'),
              ...(proxied ? [measured('X-Forwarded-For', trace.proxy.visitorIp, 'Your address, added by the host')] : []),
            ]
          : [
              measured('Status', [second, ...rest].join(' '), 'How it went'),
              measured('Time in Express', formatMs(trace.handledInMs), 'From first middleware to reply'),
              measured('Full round trip', formatMs(tookMs), 'Measured by the browser'),
            ];
      return [...lines, measured('Headers', String(message.headers.length), 'Extra facts, one per line')];
    }
    case 6:
      return [
        measured('Content-Type', header('content-type') ?? 'not sent', 'How to read the body'),
        measured('Body size', bytesLabel(message.bodyLength), 'Counted in bytes, not characters'),
        measured('Characters', String([...message.bodyText].length), 'Letters like ü and emoji need more than one byte'),
        proxied
          ? measured('Encryption', 'none on this part', 'The proxy has already removed it')
          : measured('Encryption', 'none, this is http', 'With https it would happen around here'),
      ];
    case 5:
      return [
        measured('Connection', `number ${trace.connection.id}`, 'Counted since the server started'),
        measured('Open for', formatMs(trace.connection.ageMs), 'When this request arrived'),
        measured('Request on it', `number ${trace.connection.requestNumber}`, proxied ? 'Other visitors count too' : 'Pages and scripts count too'),
      ];
    case 4:
      return message.fields.tcp;
    case 3:
      return message.fields.ip;
    case 2:
      return message.fields.ethernet;
    default: {
      const total = Object.values(message.parts).reduce((sum, part) => sum + part.length, 0);
      const bits = total * 8;
      return [
        rebuilt('Frame size', bytesLabel(total), 'Everything the layers above built'),
        rebuilt('Bits to send', bits.toLocaleString('en'), '8 for each byte'),
        rebuilt('On a 1 Gbit/s cable', `${(bits / 1000).toFixed(1)} µs`, 'Millionths of a second'),
        rebuilt('On 50 Mbit/s Wi-Fi', `${(bits / 50).toFixed(0)} µs`, 'Same bits, slower signal'),
      ];
    }
  }
}

const LOOPBACK_NOTE =
  'You are running both sides on one computer, so your system really skips this layer and hands the packet straight back. This is what would leave your network card if the server were somewhere else.';

const COPY = {
  request: {
    down7: ({ isPost }) => ({
      title: isPost ? 'The browser writes a POST request' : 'The browser writes a GET request',
      text: isPost
        ? 'React called fetch, and the browser turned that call into plain text: POST means "take this", then comes the path, a list of headers, an empty line, and your message as the body.'
        : 'React called fetch, and the browser turned that call into plain text: GET means "give me something", then comes the path and a list of headers. There is no body, because you are only asking.',
      code: isPost
        ? "fetch('/api/messages', { method: 'POST', body: JSON.stringify({ message }) })"
        : "fetch('/api/messages')",
      analogy: 'You write the letter.',
      tryIt: 'Press F12, open the Network tab, send again, and click "messages". The same lines are listed there.',
      view: 'http',
    }),
    down6: ({ isPost }, message) => ({
      title: isPost ? 'Your message becomes numbers' : 'There is no body to convert',
      text: isPost
        ? `A network can only carry numbers. JSON.stringify turned the JavaScript object into text, and UTF-8 turned that text into ${bytesLabel(message.bodyLength)}. With https, the browser would also scramble them here.`
        : 'This layer turns data into a form both sides can read. A GET carries no data, so only the request text itself is stored as numbers, one per character. With https, the browser would also scramble them here.',
      analogy: 'You write in a language the reader knows, and use a code if it is private.',
      tryIt: 'Press F12, open the Console, and run: new TextEncoder().encode("Hi")',
      view: 'encoding',
    }),
    down5: ({ trace, reused }) => ({
      title: reused ? 'The conversation is already open' : 'A new conversation is open',
      text: reused
        ? `The browser kept connection ${trace.connection.id} open from earlier, so it can skip the introductions. This is request number ${trace.connection.requestNumber} on it. No bytes are added.`
        : `The browser opened connection ${trace.connection.id} to the server ${formatMs(trace.connection.ageMs)} before the request arrived. Later requests can reuse it. No bytes are added.`,
      aside:
        'You will not find a separate "layer 5 program" on your computer. TCP and HTTP share this job. The OSI model is a map for thinking, and real software blends layers 5, 6 and 7.',
      analogy: 'You stay on one phone call instead of dialling again for every sentence.',
      tryIt: 'Send two requests within five seconds. The second one usually reuses the connection.',
      view: 'session',
    }),
    down4: ({ trace }, message) => ({
      title: 'TCP adds port numbers',
      text: `Many programs share one computer, so each conversation gets a port number. ${trace.client.port} leads back to your browser, and ${trace.server.port} leads to Express. TCP also numbers the bytes, starting here at ${message.seq}, so the other side can sort them and ask again for any that go missing.`,
      aside: segmentsNote(message),
      analogy: 'You add the flat number, because many people live at the same address.',
      tryIt: `Run this in a terminal: netstat -ano | findstr :${trace.server.port}`,
      view: 'bytes',
    }),
    down3: ({ trace }) => ({
      title: 'IP adds the computer addresses',
      text: `The IP header says which computer sent this and which one should get it. Here both are ${trace.server.ip}, which always means "this computer". For a website, the second address would belong to a machine that may be in another country.`,
      analogy: 'You add the street, the city and the country.',
      tryIt: 'Run this in a terminal to see the routers on a real path: tracert example.com',
      view: 'bytes',
    }),
    down2: () => ({
      title: 'Ethernet addresses the next stop only',
      text: 'An IP address names the final destination. A MAC address names just the next device on the way, usually your router. This header is replaced at every router. A check value at the end reveals bits damaged on the way.',
      aside: LOOPBACK_NOTE,
      analogy: 'The courier adds a label for the next depot, not for the final address.',
      tryIt: 'Run ipconfig /all and look for "Physical Address". That is your real MAC address.',
      view: 'bytes',
    }),
    down1: () => ({
      title: 'Everything becomes a signal',
      text: 'The network card turns each bit into something physical: a voltage on a copper cable, light in a fibre, or a radio wave for Wi-Fi. It has no idea what any of it means.',
      aside: LOOPBACK_NOTE,
      analogy: 'The van drives. It does not read the letters.',
      tryIt: 'Look at the small lights next to a network cable. They flicker when signals pass.',
      view: 'bits',
    }),
    across: () => ({
      title: 'Each device opens only what it needs',
      text: 'On the way to a real server, the packet passes switches and routers. A switch reads the Ethernet header and stops there. A router goes one layer deeper, reads the IP address, and wraps the packet in a new Ethernet header for the next stop. None of them needs to read your message.',
      aside: 'On localhost there are no devices in between. This step shows the usual path to a server elsewhere.',
      analogy: 'Depots read the label. Only the person it is addressed to opens the letter.',
      view: 'hops',
    }),
    up1: () => ({
      title: 'The signal becomes bits again',
      text: "The server's network card measures the signal and writes down ones and zeros. From here on, every step undoes what the browser's side did, in the opposite order.",
      analogy: 'The van arrives and is unloaded.',
      view: 'bits',
    }),
    up2: ({ trace }, message) => ({
      title: 'Is this frame for me, and is it undamaged?',
      text: `The card compares the destination MAC with its own, ${trace.server.mac}. It then calculates the check value again. If it also gets ${message.fcs}, nothing was damaged. The Ethernet wrapper has done its job and is thrown away.`,
      analogy: 'The depot checks its own label and looks for a torn parcel.',
      view: 'bytes',
    }),
    up3: ({ trace }) => ({
      title: 'Is this my address?',
      text: `The packet is addressed to ${trace.server.ip}, which is this computer, so the system keeps it. A router would have passed it on instead. The protocol number, 6, says that TCP should get what is inside.`,
      analogy: 'The letter is at the right building.',
      view: 'bytes',
    }),
    up4: ({ trace }, message) => ({
      title: 'Which program gets it?',
      text: `Port ${trace.server.port} belongs to our Node.js server, which is process ${trace.pid} on your computer. TCP checks that no bytes are missing, confirms them by asking for byte ${message.seq + message.totalLength} next, and hands the data over.`,
      analogy: 'The letter goes into the right mailbox, and the sender gets a receipt.',
      tryIt: `Run netstat -ano | findstr :${trace.server.port} and look for ${trace.pid} in the last column.`,
      view: 'bytes',
    }),
    up5: ({ trace }) => ({
      title: 'Which conversation does this belong to?',
      text: `Node.js may be talking to many browsers at once. It matches these bytes to connection ${trace.connection.id}, so that the reply goes back to you and nobody else.`,
      analogy: 'The person answering knows which call you are on.',
      view: 'session',
    }),
    up6: ({ isPost }, message) => ({
      title: isPost ? 'The numbers become an object again' : 'There is no body to read',
      text: isPost
        ? `The Content-Type header says the body is JSON. express.json() reads the ${bytesLabel(message.bodyLength)} as text, parses the text, and puts the result in req.body.`
        : 'A GET has no body, so express.json() has nothing to do. Send a POST to see it turn bytes back into an object.',
      code: isPost ? 'app.use(express.json())' : undefined,
      analogy: 'The reader understands the language you wrote in.',
      view: 'encoding',
    }),
    up7: ({ isPost, failed, status, trace }) => ({
      title: failed ? 'Express reads the request and refuses it' : 'Express runs your route',
      text: failed
        ? `The route ran, saw that the message was not acceptable, and chose to answer ${status}. Every layer below did its job perfectly. An HTTP error is the application saying no, not the network failing.`
        : isPost
          ? `Express matched the method and path to a route. The route saved your message in an array on the server. The whole visit took ${formatMs(trace.handledInMs)}.`
          : `Express matched the method and path to a route. The route picked the latest messages from an array on the server. The whole visit took ${formatMs(trace.handledInMs)}.`,
      code: isPost ? "app.post('/api/messages', (req, res) => { ... })" : "app.get('/api/messages', (req, res) => { ... })",
      analogy: 'The reader finally reads the letter.',
      tryIt: 'Open server/app.js to see this route.',
      view: 'http',
    }),
  },

  response: {
    down7: ({ isPost, failed, status }) => ({
      title: 'Express writes the reply',
      text: `The reply starts with a status line. ${statusMeaning(status)} Then come headers and an empty line, and after that the body.`,
      code: failed
        ? "res.status(400).json({ error })"
        : isPost
          ? 'res.status(201).json({ saved })'
          : 'res.json({ messages })',
      analogy: 'The reader writes back.',
      view: 'http',
    }),
    down6: (context, message) => ({
      title: 'The object becomes numbers',
      text: `res.json() turned a JavaScript object on the server into JSON text, then into ${bytesLabel(message.bodyLength)}. The Content-Length header tells the other side how many to expect.`,
      analogy: 'The answer is written in the same shared language.',
      view: 'encoding',
    }),
    down5: ({ trace }) => ({
      title: 'Same conversation, other direction',
      text: `The reply uses connection ${trace.connection.id} again. The server does not need to find your browser or call it back, because the line is still open.`,
      analogy: 'You are still on the same call.',
      view: 'session',
    }),
    down4: ({ trace }, message) => ({
      title: 'The ports swap places',
      text: `Now ${trace.server.port} is the sender and ${trace.client.port} is the destination. The acknowledgement number, ${message.ack}, tells the browser that its whole request arrived.`,
      aside: segmentsNote(message),
      analogy: 'The sender and receiver trade places on the envelope.',
      view: 'bytes',
    }),
    down3: () => ({
      title: 'The addresses swap too',
      text: 'The server learned your address from the packet you sent, so it knows where to reply. On the internet, the reply may even travel back along a different path.',
      analogy: 'The return address becomes the delivery address.',
      view: 'bytes',
    }),
    down2: () => ({
      title: 'A new frame for the first stop back',
      text: 'The Ethernet header from the request is long gone. The server builds a new one, addressed to the next device on the way back, with a new check value.',
      aside: LOOPBACK_NOTE,
      analogy: 'A new courier label for the return trip.',
      view: 'bytes',
    }),
    down1: () => ({
      title: 'Signals again',
      text: "The server's network card sends the bits out as voltage, light or radio waves.",
      analogy: 'Another van sets off.',
      view: 'bits',
    }),
    across: () => ({
      title: 'Back across the network',
      text: 'The same kinds of devices pass the reply along, and each one again opens only the layers it needs.',
      aside: 'On localhost there are no devices in between. This step shows the usual path from a server elsewhere.',
      analogy: 'The same depots, in the other direction.',
      view: 'hops',
    }),
    up1: () => ({
      title: 'Your network card hears the signal',
      text: 'Ones and zeros again, this time on your side.',
      analogy: 'The van reaches your street.',
      view: 'bits',
    }),
    up2: (context, message) => ({
      title: 'Undamaged, and for this computer',
      text: `The check value matches ${message.fcs}, and the MAC address is yours. The Ethernet wrapper is removed.`,
      analogy: 'Your local depot accepts the parcel.',
      view: 'bytes',
    }),
    up3: ({ trace }) => ({
      title: 'The address is yours',
      text: `The destination, ${trace.client.ip}, is this computer. The IP wrapper is removed and TCP takes over.`,
      analogy: 'It is at your building.',
      view: 'bytes',
    }),
    up4: ({ trace }) => ({
      title: 'The port leads back to the browser',
      text: `Your system sees port ${trace.client.port} and knows which program is waiting. Without ports, it could not tell your browser's data from, say, a game's.`,
      analogy: 'It lands in your mailbox, not the one next to it.',
      view: 'bytes',
    }),
    up5: ({ trace }) => ({
      title: 'The browser matches it to your request',
      text: `The bytes arrived on connection ${trace.connection.id}, where one request was waiting for an answer. This must be that answer.`,
      analogy: 'You asked a question on this call, so this is the answer to it.',
      view: 'session',
    }),
    up6: () => ({
      title: 'Numbers become a JavaScript object',
      text: 'response.json() reads the bytes as UTF-8 text and parses the text as JSON. React now has a normal object to work with.',
      code: 'const data = await response.json()',
      analogy: 'You read the reply in a language you know.',
      view: 'encoding',
    }),
    up7: ({ tookMs, failed, stepCount }) => ({
      title: failed ? 'React has the answer: no' : 'React has the answer',
      text: `You have just walked through ${stepCount} steps. The real thing took ${formatMs(tookMs)}, there and back.`,
      analogy: 'You read the reply.',
      tryIt: failed
        ? 'Now send a POST with some text in it and compare the status line.'
        : 'Send the other kind of request and compare the first two steps.',
      view: 'result',
    }),
  },
};

function statusMeaning(status) {
  if (status === 200) return '200 means it worked.';
  if (status === 201) return '201 means something new was created.';
  if (status === 400) return '400 means the request itself was not acceptable.';
  return `${status} is the result code.`;
}

function segmentsNote(message) {
  if (message.segments < 2) return undefined;
  return `This message is too big for one packet, so TCP cuts it into ${message.segments}. The first one is shown here.`;
}
