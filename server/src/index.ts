import { analyticsFromEnv } from './analytics.js';
import { createLounge } from './lounge.js';

const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || '127.0.0.1';
const clientOrigins = (process.env.CLIENT_ORIGIN ?? '').split(',').map(value => value.trim()).filter(Boolean);

// Optional admission limits for a small hosted instance; a missing or invalid value means no limit.
function positiveLimit(name: string) {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

const lounge = createLounge({ clientOrigins, maxRooms: positiveLimit('MAX_ROOMS'), maxPlayers: positiveLimit('MAX_PLAYERS'),
  analytics: analyticsFromEnv() });
lounge.http.listen(port, host, () => console.log(`SportVerse server: http://${host}:${port}`));
process.once('SIGTERM', () => void lounge.close());
process.once('SIGINT', () => void lounge.close());
