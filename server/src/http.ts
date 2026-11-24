import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import sirv from 'sirv';
import type { PublicRoomSummary, WatchRoom } from '../../shared/protocol.js';
import { isMatchdayStadium } from '../../shared/matchday.js';

export function createHttpServer(roomInfo?: (id: string) => WatchRoom | undefined,
  publicRooms?: (stadiumId?: string) => PublicRoomSummary[]) {
  const assets = resolve('client/dist');
  const serve = process.env.NODE_ENV === 'production' && existsSync(resolve(assets, 'index.html'))
    ? sirv(assets, { etag: true }) : undefined;
  return createServer((request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    // The demo is shared by invitation only; keep every page, video and API response out of search results.
    response.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const healthy = request.url === '/health' && (request.method === 'GET' || request.method === 'HEAD');
    if (healthy) {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify({ status: 'ok' }));
      return;
    }
    const path = request.url?.split('?')[0];
    if (path === '/api/public-rooms' && (request.method === 'GET' || request.method === 'HEAD')) {
      const stadiumId = new URL(request.url!, 'http://localhost').searchParams.get('stadiumId') ?? undefined;
      if (stadiumId !== undefined && !isMatchdayStadium(stadiumId)) {
        response.writeHead(400, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        response.end(request.method === 'HEAD' ? undefined : JSON.stringify({ error: 'unsupportedStadium' }));
        return;
      }
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(request.method === 'HEAD' ? undefined : JSON.stringify(publicRooms?.(stadiumId) ?? []));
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
      if (path === '/' || path === '/index.html') response.setHeader('Cache-Control', 'no-cache');
      serve(request, response);
      return;
    }
    response.writeHead(404);
    response.end();
  });
}
