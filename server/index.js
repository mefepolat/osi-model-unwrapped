import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createServer } from './app.js';
import { stopRecording } from './wiretap.js';

// 127.0.0.1 keeps the app private to this computer and always gives IPv4
// addresses, which are easier to read than IPv6 ones.
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT) || 3000;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const { app, server } = createServer();

if (process.argv.includes('--dev')) {
  // Vite runs inside Express instead of on its own port. A separate Vite proxy
  // would sit between the browser and Express, and the port numbers shown on
  // the page would be the proxy's, not the browser's.
  const { createServer: createVite } = await import('vite');
  const vite = await createVite({
    configFile: path.join(root, 'vite.config.js'),
    server: { middlewareMode: true, hmr: { server } },
  });
  server.on('upgrade', (req) => stopRecording(req.socket));
  app.use(vite.middlewares);
} else {
  const dist = path.join(root, 'dist');
  if (!existsSync(dist)) {
    console.error('There is no build yet. Run "npm run build" first, or use "npm run dev".');
    process.exit(1);
  }
  app.use(express.static(dist));
}

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Close the other program, or set PORT to another number.`);
    process.exit(1);
  }
  throw error;
});

server.listen(PORT, HOST, async () => {
  const url = `http://${HOST}:${PORT}`;
  await warmUp(url);
  console.log(`Open ${url}`);
});

// The first JSON body makes Express load its text-decoding tables, which can
// take 300 ms. Do that now, so the first trip shown on the page is a normal one.
async function warmUp(url) {
  await fetch(`${url}/api/warm-up`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
}
