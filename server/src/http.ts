import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import sirv from 'sirv';

export function createHttpServer() {
  const assets = resolve('client/dist');
  const serve = process.env.NODE_ENV === 'production' && existsSync(resolve(assets, 'index.html'))
    ? sirv(assets, { etag: true }) : undefined;
  return createServer((request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    const healthy = request.url === '/health' && (request.method === 'GET' || request.method === 'HEAD');
    if (healthy) {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify({ status: 'ok' }));
      return;
    }
    if (serve && (request.method === 'GET' || request.method === 'HEAD')) {
      serve(request, response);
      return;
    }
    response.writeHead(404);
    response.end();
  });
}
