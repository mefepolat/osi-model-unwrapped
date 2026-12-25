# OSI Model Unwrapped

**An interactive OSI model visualizer that uses a real request, not a made-up one.**

The OSI model is hard to picture because you never see it happen. This app sends one real GET or POST request from React to
an Express server, records the bytes, and replays the trip in 30 steps: down through the browser's seven layers, across the
network, up through the server's layers, and back.

![The app at layer 2. The message sits inside HTTP, TCP, IP and Ethernet wrappers, between the browser's layers and the server's layers.](docs/screenshot.jpg)

- See your message get wrapped by HTTP, TCP, IP and Ethernet, then unwrapped on the other side.
- Point at a port, an address or a checksum to find its exact bytes in the packet.
- Read a short explanation and an everyday comparison at every step.
- Always know which values were measured and which were rebuilt.

## Install and run on your computer

### 1. Check that you have Node.js

You need [Node.js](https://nodejs.org) 22.12 or newer. The LTS version from the website is fine, and npm comes with it. Check
your version in a terminal:

```
node --version
```

### 2. Get the code

With [Git](https://git-scm.com):

```
git clone https://github.com/mefepolat/osi-model-unwrapped.git
cd osi-model-unwrapped
```

Without Git: click the green **Code** button at the top of this page, choose **Download ZIP**, unzip it, and open a terminal
in that folder.

### 3. Install the packages

```
npm install
```

You only need to do this once.

### 4. Start it

```
npm run dev
```

When you see `Open http://127.0.0.1:3000`, open that address in your browser. This one command starts both Express and React.

### 5. Use it

Click **Send GET**, or type a message and click **Send POST**. Then move through the trip with **Next**, the left and right
arrow keys, or **Play**. Click any layer to jump to it.

To stop the app, press `Ctrl+C` in the terminal.

### If something goes wrong

| Problem                                                             | What to do                                                     |
| ------------------------------------------------------------------- | -------------------------------------------------------------- |
| `Port 3000 is already in use`                                       | Close the other program, or choose another port (see below)    |
| PowerShell says `npm.ps1 cannot be loaded`                          | Use `npm.cmd install` and `npm.cmd run dev` instead            |
| `Unsupported engine` or a syntax error                              | Update Node.js to 22.12 or newer                               |
| `There is no build yet`                                             | Run `npm run build` before `npm start`, or use `npm run dev`   |
| The page says there is no answer from the server                    | Check that the terminal with `npm run dev` is still open       |

To use another port, for example 4000:

| Terminal                | Command                              |
| ----------------------- | ------------------------------------ |
| PowerShell              | `$env:PORT = 4000; npm run dev`      |
| Command Prompt          | `set PORT=4000&& npm run dev`        |
| macOS or Linux terminal | `PORT=4000 npm run dev`              |

### All commands

| Command         | What it does                                      |
| --------------- | ------------------------------------------------- |
| `npm run dev`   | Express and React together, with live reload      |
| `npm test`      | Checks the recorded bytes and the rebuilt headers |
| `npm run build` | Builds the React app into `dist`                  |
| `npm start`     | Runs Express with the built app                   |

## Host your own copy

You can also put the app online, so that others only need a link. The file `render.yaml` has the settings for
[Render](https://render.com), which has a free plan.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/mefepolat/osi-model-unwrapped)

1. Click the button and sign in to Render, or create an account.
2. Check the settings and confirm. Render installs, builds and starts the app.
3. Open the `onrender.com` address that Render shows you.

Good to know before you share the link:

- The free plan [goes to sleep after 15 minutes without visitors](https://render.com/docs/free). The next visitor waits about
  a minute.
- Visitors can't see each other's messages. Messages and recordings are only kept in memory. A recording is deleted after a
  minute, and everything is gone when the app restarts or goes to sleep.
- A recording contains the visitor's IP address and browser details, and only that visitor can open it.

Any other host that runs Node.js works too. Build with `npm ci --include=dev && npm run build`, start with `npm start`, and set
`HOST` to `0.0.0.0`. The app uses the port in `PORT`.

### Why the hosted version looks different

At a hosting company, your browser does not talk to Express directly. It talks to the host's proxy, and the proxy passes the
request on. Express only sees that last part. The hosted version therefore shows the proxy on the left, with its ports and
addresses, and adds one step at each end for the trip between you and the host. To follow a request that starts in your own
browser, run the app on your computer.

## Things to try

1. Send a GET, then a POST, and compare step 2. A GET has no body to convert.
2. Send an empty POST. The server answers 400, yet every layer below did its job.
3. Send two requests within five seconds and look at layer 5. The second one usually reuses the connection.
4. Type `ü` or an emoji and compare characters with bytes at layer 6.
5. Point at a row in the table at layers 4, 3 and 2 to find its bytes in the packet.
6. Stop the server and send again.

Some steps suggest a command to run yourself. Those are for Windows. On other systems, use:

| Windows                        | macOS                | Linux              |
| ------------------------------ | -------------------- | ------------------ |
| `netstat -ano \| findstr :3000` | `lsof -nP -i :3000`  | `ss -tanp`         |
| `tracert example.com`          | `traceroute example.com` | `traceroute example.com` |
| `ipconfig /all`                | `ifconfig`           | `ip link`          |

## The seven layers in this app

| Layer          | Its job                                 | What you see here                                  |
| -------------- | --------------------------------------- | -------------------------------------------------- |
| 7 Application  | Decides what to say                     | The HTTP request and reply, `fetch()`, the route   |
| 6 Presentation | Turns data into a shared form           | JSON and UTF-8 bytes, a preview of encryption      |
| 5 Session      | Keeps a conversation open               | The connection and the requests that share it      |
| 4 Transport    | Finds the right program, keeps order    | TCP ports, sequence numbers, checksum              |
| 3 Network      | Finds the right computer                | IP addresses, time to live                         |
| 2 Data link    | Reaches the next device                 | MAC addresses, the frame check                     |
| 1 Physical     | Moves the signal                        | Bits as a signal                                   |

## What is real and what is rebuilt

Every value on the page is marked **Measured** or **Rebuilt**.

| Layer          | Measured                                                      | Rebuilt                                      |
| -------------- | ------------------------------------------------------------- | -------------------------------------------- |
| 7 Application  | The exact HTTP text, status and timings                       |                                              |
| 6 Presentation | The exact body bytes                                          | The https preview, made with a throwaway key |
| 5 Session      | Which connection was used, its age and earlier requests on it |                                              |
| 4 Transport    | Ports, and byte positions counted from 1                      | Flags, window, checksum                      |
| 3 Network      | IP addresses                                                  | Time to live, lengths, checksum              |
| 2 Data link    |                                                               | Everything, with made-up MAC addresses       |
| 1 Physical     |                                                               | Everything, simplified                       |

The operating system adds the headers for layers 4 to 2 and does not show them to normal programs, so the app builds them
again from the public standards. The checksums are really calculated from your bytes.

When you run the app yourself, both sides are on your computer, so the packet never reaches a cable, and layers 2 and 1 are skipped in reality. The page
shows what would be sent if the server were somewhere else. To see real packets, use [Wireshark](https://www.wireshark.org)
with its loopback adapter.

The OSI model is also a way of thinking, not a list of programs. Real software blends layers 5, 6 and 7.

## How it works

```
server/
  index.js            starts Express, and Vite inside it during development
  app.js              the GET and POST routes
  messages.js         keeps each visitor's messages apart
  wiretap.js          records the raw bytes on each connection
  frame.js            builds TCP, IP and Ethernet headers
  trace.js            turns a recording into data for the page
client/src/
  api.js              sends the request, then fetches its recording
  journey.js          the 30 steps and all their text
  journey.hosted.js   what changes when a host's proxy is involved
  components/         the page
test/                 server tests
render.yaml           settings for hosting on Render
```

Each reply carries an `X-Trace-Id` header. The page uses it to fetch the recording from `/api/traces/:id`.

Express and React share one port on purpose. A separate Vite server would pass requests along through a proxy, and the page
would show the proxy's port instead of your browser's.

The browser makes up a random id and sends it as `X-Visitor-Id`, so the server can keep each visitor's messages apart.

Unless you set `HOST`, the server only accepts connections from your own computer.

## Licence

[MIT](LICENSE)
