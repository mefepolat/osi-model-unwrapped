// What changes in the story when the app runs at a hosting company.
//
// There, the browser does not talk to Express. It talks to the host's proxy, and
// the proxy sends the request on. Express can only record that last part, so the
// left side of the page is the proxy, and the trip gets one extra step at each
// end. Anything not listed here is the same as in journey.js.

import { bytesLabel, formatMs } from './format.js';

const SKIPPED_NOTE =
  'The proxy hands the request to Express on the same computer, so the system really skips this layer. This is what would be sent if they ran on two machines.';
const HARDWARE_NOTE =
  "The host takes care of this layer, and a program can't see it. The MAC addresses here are made up, but the header has the real format.";

const SIGNAL_NOTE =
  "The host takes care of this layer, and a program can't see it. The signal shown here is worked out from the rebuilt packet.";

const PROTOCOLS = { 'http/1.1': 'HTTP/1.1', h2: 'HTTP/2', h3: 'HTTP/3' };
export const protocolName = (protocol) => PROTOCOLS[protocol] ?? 'HTTP';

export const HOSTED_COPY = {
  request: {
    relay: ({ trace, protocol }) => ({
      title: 'First, your browser calls the host',
      text: `This copy runs at a hosting company. Your browser sent the request ${
        trace.proxy.scheme === 'https' ? 'over https ' : ''
      }to the host's proxy, a program that receives the traffic for many sites. The proxy opened all seven layers and now sends the request on to Express. This app can only record that last part, so that is the trip you follow next.`,
      aside:
        protocol === 'h3'
          ? 'Your browser used HTTP/3, which runs over UDP instead of TCP. On the last part you will see ordinary TCP.'
          : 'The first part of the trip went through the same seven layers. To follow a request that starts in your own browser, run this app on your computer.',
      analogy: 'You hand your letter to the reception desk, not to the person it is for.',
      tryIt: `Run "tracert ${location.hostname}" on Windows, or "traceroute ${location.hostname}" on macOS and Linux, to see the routers between you and the host.`,
      view: 'route',
    }),
    down7: ({ method }) => ({
      title: 'The proxy writes the request for Express',
      text: `The proxy has read your ${method}. Now it writes the request again as plain text for Express and adds some headers of its own. X-Forwarded-For carries your address, because Express would otherwise only know the proxy's.`,
      code: undefined,
      analogy: 'Reception puts your letter in an internal envelope and notes who it came from.',
      tryIt:
        'Press F12, open the Network tab, send again, and click "messages". That list is what your browser sent. This one is what Express received.',
    }),
    down6: ({ isPost }, message) => ({
      text: isPost
        ? `A network can only carry numbers. Your browser turned your message into JSON text, and UTF-8 turned that text into ${bytesLabel(message.bodyLength)}. It also encrypted them for the trip to the host. The proxy decrypted them, so Express receives them readable.`
        : 'This layer turns data into a form both sides can read. A GET carries no data, so only the request text itself is stored as numbers, one per character. Your browser encrypted it for the trip to the host, and the proxy decrypted it.',
    }),
    down5: ({ trace, reused }) => ({
      title: reused ? 'The proxy reuses an open conversation' : 'The proxy opens a conversation',
      text: reused
        ? `The proxy keeps connections to Express open and uses them for many visitors. This is request number ${trace.connection.requestNumber} on connection ${trace.connection.id}. No bytes are added.`
        : `The proxy opened connection ${trace.connection.id} to Express ${formatMs(trace.connection.ageMs)} before the request arrived. It can use it again for the next visitor. No bytes are added.`,
      tryIt: undefined,
    }),
    down4: ({ trace }, message) => ({
      text: `Many programs share one computer, so each conversation gets a port number. ${trace.client.port} leads back to the proxy, and ${trace.server.port} leads to Express. Your browser used a port of its own to reach the host, but Express never sees it. TCP also numbers the bytes, starting here at ${message.seq}, so none get lost or mixed up.`,
      tryIt: 'Run "netstat -n" in a terminal to see the ports your own computer is using right now.',
    }),
    down3: ({ trace, sameComputer }) => ({
      text: `The IP header says which computer sent this and which one should get it. ${
        sameComputer
          ? `Here both are ${trace.server.ip}, because the last piece of the host's proxy runs on the same computer as Express.`
          : `Here that is ${trace.client.ip} for the proxy and ${trace.server.ip} for Express.`
      } Your own address is not in this header. The proxy wrote it into X-Forwarded-For, up at layer 7.`,
      tryIt: undefined,
    }),
    down2: ({ sameComputer }) => ({
      text: 'An IP address names the final destination. A MAC address names just the next device on the way, such as a router. This header is replaced at every router. A check value at the end reveals bits damaged on the way.',
      aside: sameComputer ? SKIPPED_NOTE : HARDWARE_NOTE,
      tryIt: 'Run "ipconfig /all" on Windows, or "ifconfig" on macOS, to find the MAC address of your own network card.',
    }),
    down1: ({ sameComputer }) => ({ aside: sameComputer ? SKIPPED_NOTE : SIGNAL_NOTE }),
    across: ({ sameComputer }) => ({
      text: `${
        sameComputer
          ? 'On its way from you to the host, your request passed switches and routers.'
          : "Between the proxy and Express, the packet may pass switches and routers in the host's data centre."
      } A switch reads the Ethernet header and stops there. A router goes one layer deeper, reads the IP address, and wraps the packet in a new Ethernet header for the next stop.`,
      aside: `${
        sameComputer ? 'On this last part there are no devices in between, because both programs run on one computer. ' : ''
      }The proxy is different from a router. It opens everything up to layer 7, which is why you have to trust a host with your data.`,
    }),
    up1: () => ({
      text: "The server's network card measures the signal and writes down ones and zeros. From here on, every step undoes what the proxy's side did, in the opposite order.",
    }),
    up3: ({ trace }) => ({
      text: `The packet is addressed to ${trace.server.ip}, the computer that runs Express, so its system keeps it. A router would have passed it on instead. The protocol number, 6, says that TCP should get what is inside.`,
    }),
    up4: ({ trace }, message) => ({
      text: `Port ${trace.server.port} belongs to our Node.js server, which is process ${trace.pid} on the host's computer. TCP checks that no bytes are missing, confirms them by asking for byte ${message.seq + message.totalLength} next, and hands the data over.`,
      tryIt: undefined,
    }),
    up5: ({ trace }) => ({
      text: `Node.js matches these bytes to connection ${trace.connection.id}, so the reply goes back to the proxy on the same line. The proxy remembers that it was you who asked.`,
    }),
  },

  response: {
    down5: ({ trace }) => ({
      text: `The reply uses connection ${trace.connection.id} again, which is still open. It leads to the proxy, not straight to you.`,
    }),
    down4: ({ trace }, message) => ({
      text: `Now ${trace.server.port} is the sender and ${trace.client.port} is the destination. The acknowledgement number, ${message.ack}, tells the proxy that the whole request arrived.`,
    }),
    down3: () => ({
      text: "The server learned the proxy's address from the packet it received, so it knows where to reply. It does not need to know how to reach you.",
    }),
    down2: ({ sameComputer }) => ({ aside: sameComputer ? SKIPPED_NOTE : HARDWARE_NOTE }),
    across: ({ sameComputer }) => ({
      text: sameComputer
        ? 'Here the reply stays on one computer. On its way from the host to you, it passes the same kinds of devices as before, and each one again opens only the layers it needs.'
        : 'The same kinds of devices pass the reply along, and each one again opens only the layers it needs.',
      aside: 'After this part, the proxy still has to send the reply across the internet to you.',
    }),
    up1: () => ({
      title: "The proxy's network card hears the signal",
      text: "Ones and zeros again, this time on the proxy's side.",
      analogy: 'The van is back at the building with the reception desk.',
    }),
    up2: (context, message) => ({
      title: 'Undamaged, and for the proxy',
      text: `The check value matches ${message.fcs}, and the MAC address is the proxy's. The Ethernet wrapper is removed.`,
      analogy: 'The depot accepts the parcel.',
    }),
    up3: ({ trace, sameComputer }) => ({
      title: "The address is the proxy's",
      text: `The destination, ${trace.client.ip}, is ${sameComputer ? 'this same computer, where the proxy runs too' : "the proxy's computer"}. The IP wrapper is removed and TCP takes over.`,
      analogy: 'It is at the right building.',
    }),
    up4: ({ trace }) => ({
      title: 'The port leads back to the proxy',
      text: `The system sees port ${trace.client.port} and knows that the proxy is waiting for this data.`,
      analogy: 'It lands in the mailbox of the reception desk.',
    }),
    up5: ({ trace }) => ({
      title: 'The proxy matches it to your request',
      text: `The bytes arrived on connection ${trace.connection.id}, where your request was waiting for an answer. This must be that answer.`,
    }),
    up6: (context, message) => ({
      title: 'The proxy passes the body along',
      change: 'Passed on unchanged',
      text: `The proxy does not need to understand the JSON. It takes the ${bytesLabel(message.bodyLength)} as they are and encrypts them for the trip to your browser.`,
      code: undefined,
      analogy: 'Reception forwards the letter without needing to know what it says.',
    }),
    up7: () => ({
      title: 'The proxy has the whole reply',
      text: 'It reads the status line and the headers, and may add or change some. Then it sends the reply on to your browser.',
      analogy: 'Reception puts the reply in an envelope with your address on it.',
      tryIt: undefined,
      view: 'http',
    }),
    relay: ({ tookMs, failed, stepCount }) => ({
      title: failed ? 'React has the answer: no' : 'React has the answer',
      text: `Your browser decrypted the reply, and response.json() turned the bytes back into a JavaScript object. You have just walked through ${stepCount} steps. The real thing took ${formatMs(tookMs)}, there and back across the internet.`,
      code: 'const data = await response.json()',
      analogy: 'The reply reaches your hands.',
      tryIt: failed
        ? 'Now send a POST with some text in it and compare the status line.'
        : 'Send the other kind of request and compare the first three steps.',
      view: 'result',
    }),
  },
};
