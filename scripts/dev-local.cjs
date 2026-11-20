'use strict';

const http = require('node:http');
const path = require('node:path');
const next = require('next');

async function main() {
  process.env.NODE_ENV ??= 'development';
  const host = '127.0.0.1';
  const port = Number(process.env.PORT || 3000);
  const app = next({ dev: true, hostname: host, port, dir: path.resolve(__dirname, '..') });
  await app.prepare();
  const handle = app.getRequestHandler();
  const server = http.createServer((request, response) => handle(request, response));
  server.once('error', error => { console.error(error.message); process.exit(1); });
  server.listen(port, host, () => {
    // A genuine listening socket, shared with the server-side route bundles.
    // Environment variables and request headers alone cannot enable the local budget.
    process[Symbol.for('rallynote.loopback.dev.listener')] = server;
    console.log(`RallyNote is listening at http://${host}:${server.address().port}`);
  });
}

main().catch(error => { console.error(error.message); process.exit(1); });
