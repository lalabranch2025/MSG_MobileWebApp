import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import sirv from 'sirv';
import type { WatchRoom } from '../../shared/protocol.js';

export function createHttpServer(roomInfo?: (id: string) => WatchRoom | undefined) {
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
    if (request.url?.startsWith('/api/rooms/') && (request.method === 'GET' || request.method === 'HEAD')) {
      const id = request.url.slice('/api/rooms/'.length).split('?')[0];
      const room = roomInfo?.(id);
      response.writeHead(room ? 200 : 404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(request.method === 'HEAD' ? undefined : JSON.stringify(room ?? { error: 'roomExpired' }));
      return;
    }
    if (serve && (request.method === 'GET' || request.method === 'HEAD')) {
      // Revalidate the entry document so a refreshed preview loads the newest hashed bundle.
      const path = request.url?.split('?')[0];
      if (path === '/' || path === '/index.html') response.setHeader('Cache-Control', 'no-cache');
      serve(request, response);
      return;
    }
    response.writeHead(404);
    response.end();
  });
}
