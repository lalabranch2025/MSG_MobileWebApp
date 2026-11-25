import type { AnalyticsEvent, AnalyticsParams } from '../../shared/analytics.js';

/**
 * One accepted action. Rooms and participants are random ids; nicknames, chat text,
 * voice, addresses and coordinates are never recorded (docs/ANALYTICS.md).
 */
export interface ServerAnalyticsEvent extends AnalyticsParams {
  event: AnalyticsEvent;
  at: number;
  room_id: string;
  stadium_id: string;
  participant_id: string;
}

export type AnalyticsSink = (event: ServerAnalyticsEvent) => void;

/** JSON lines on stdout, so a host log (Render) or a log shipper can collect them. */
export function stdoutAnalytics(write = (line: string) => process.stdout.write(line)): AnalyticsSink {
  return event => write(JSON.stringify({ type: 'analytics', ...event }) + '\n');
}

/** Off unless ANALYTICS_LOG=stdout, so local development and tests log nothing. */
export function analyticsFromEnv(value = process.env.ANALYTICS_LOG): AnalyticsSink | undefined {
  return value?.trim().toLowerCase() === 'stdout' ? stdoutAnalytics() : undefined;
}
