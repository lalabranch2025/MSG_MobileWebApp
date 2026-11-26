import type { CSSProperties, ReactNode } from 'react'
import { getClub } from '../../shared/clubs'

type SymbolName = 'world' | 'guide' | 'user' | 'users' | 'arrow' | 'enter' | 'keyboard' | 'chat' | 'expand' | 'shrink' | 'camera' | 'close' | 'ball' | 'pin' | 'send' | 'exit' | 'wave' | 'cheer' | 'heart' | 'up' | 'watch' | 'back' | 'volume' | 'muted' | 'mic' | 'micOff' | 'settings' | 'link' | 'check' | 'more' | 'shirt' | 'shuffle' | 'undo' | 'rotateLeft' | 'rotateRight'

const paths: Record<SymbolName, ReactNode> = {
  world: <><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></>,
  guide: <><path d="M3 4h5c2 0 3 .7 4 2 1-1.3 2-2 4-2h5v14h-5c-2 0-3 .7-4 2-1-1.3-2-2-4-2H3z"/><path d="M12 6v14"/></>,
  user: <><circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></>,
  users: <><circle cx="9" cy="8" r="3"/><path d="M3 19v-1a6 6 0 0 1 12 0v1m1-13a3 3 0 0 1 0 5m2 3a5 5 0 0 1 3 5"/></>,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  enter: <><path d="M14 4h5v16h-5M3 12h11m-4-4 4 4-4 4"/></>,
  keyboard: <><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h1m3 0h1m3 0h1m3 0h1M5 12h1m3 0h1m3 0h1m3 0h1M8 15h8"/></>,
  chat: <path d="M20 11a8 8 0 0 1-8 8H8l-5 3 1.2-6A8.2 8.2 0 1 1 20 11Z"/>,
  expand: <path d="M8 3H3v5m13-5h5v5M8 21H3v-5m13 5h5v-5"/>,
  shrink: <path d="M3 8h5V3m8 0v5h5M3 16h5v5m8 0v-5h5"/>,
  camera: <><path d="M4 7h4l2-3h4l2 3h4a1 1 0 0 1 1 1v11H3V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="12.5" r="3"/></>,
  close: <path d="m6 6 12 12m0-12L6 18"/>,
  ball: <><circle cx="12" cy="12" r="9"/><path d="m12 8 4 3-1.5 4.8h-5L8 11Zm0 0V3m4 8 4.7-1.6m-6.2 6.4 3.2 3.6m-8.2-3.6-3.1 3.6M8 11 3.3 9.4"/></>,
  pin: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/></>,
  send: <><path d="m3 10 18-7-7 18-2.5-8.5L3 10Z"/><path d="m11.5 12.5 6-6"/></>,
  exit: <path d="M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5"/>,
  wave: <><path d="m5.5 14-1-4c-.4-1.5 1.5-2 2-.6l1.6 3.4-1.4-7c-.3-1.3 1.7-1.7 2-.4l1.5 6.2L9 4c-.2-1.4 1.8-1.7 2-.4l1.6 7.8-.7-6.6c-.1-1.4 1.9-1.5 2-.1l.9 7.2 1.6-2.2c1.2-1.6 3.2-.3 2.2 1.4l-2.7 5.2c-1.1 2.4-2.7 4.6-5.7 4.3-2.6-.3-4.1-2.7-4.7-6.6Z"/><path d="M17 3a7 7 0 0 1 3 4"/></>,
  cheer: <><path d="m3 10 15-5v13L3 14Zm3 5 2 5h3l-2-5m12-4h1"/></>,
  heart: <path d="M20.3 5.7a5.4 5.4 0 0 0-7.6 0l-.7.7-.7-.7a5.4 5.4 0 0 0-7.6 7.6L12 21l8.3-7.7a5.4 5.4 0 0 0 0-7.6Z"/>,
  up: <path d="m6 14 6-6 6 6"/>,
  watch: <><rect x="2.5" y="4.5" width="19" height="14" rx="2.5"/><path d="m10 8.5 5 3-5 3z" fill="currentColor" strokeWidth="1"/><path d="M8 21h8"/></>,
  back: <path d="m14.5 5-7 7 7 7"/>,
  volume: <><path d="M3 9h4l5-5v16l-5-5H3z"/><path d="M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></>,
  muted: <><path d="M3 9h4l5-5v16l-5-5H3z"/><path d="m16 9 5 6m0-6-5 6"/></>,
  mic: <><rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5.5 10.5v1a6.5 6.5 0 0 0 13 0v-1M12 18v3.5m-3.5 0h7"/></>,
  micOff: <><path d="m3 3 18 18M9 9v2.5a3 3 0 0 0 4.8 2.4M15 9.5v-4a3 3 0 0 0-5.5-1.6M5.5 10.5v1A6.5 6.5 0 0 0 17 15.7M18.5 12v-1.5M12 18v3.5m-3.5 0h7"/></>,
  settings: <><path d="M4 7h6m5 0h5M4 17h2m5 0h9"/><circle cx="12.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/></>,
  link: <><path d="m9.5 14.5 5-5m-6.3 1.4-1.4 1.4a3.4 3.4 0 0 0 4.8 4.8l3.4-3.4m.8-.6 1.4-1.4a3.4 3.4 0 0 0-4.8-4.8L9 10.3"/></>,
  check: <path d="m4 12 5 5L20 6"/>,
  more: <><circle cx="5" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="19" cy="12" r="1.5" fill="currentColor"/></>,
  shirt: <path d="M8 3 3.5 5.5 5 10l2.5-1V21h9V9l2.5 1 1.5-4.5L16 3c-.6 1.6-2.1 2.6-4 2.6S8.6 4.6 8 3Z"/>,
  shuffle: <><path d="M3 7h3.5c4.5 0 6.5 10 11 10H21m0 0-3-3m3 3-3 3"/><path d="M3 17h3.5c1.6 0 2.8-1.2 3.8-2.8m3.4-4.4c1-1.6 2.2-2.8 3.8-2.8H21m0 0-3-3m3 3-3 3"/></>,
  undo: <><path d="M9 7 4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 0 12h-2" transform="translate(0 -6)"/></>,
  rotateLeft: <><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/></>,
  rotateRight: <><path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4h-4"/></>,
}

export function Icon({ name, size = 18, style }: { name: SymbolName; size?: number; style?: CSSProperties }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}>{paths[name]}</svg>
}

export function Brand() {
  return <span className="brand" aria-label="SportVerse">
    <svg className="brand-mark" aria-hidden="true" viewBox="0 0 44 32"><path fill="#4294ff" d="M13 2h29l-5.4 7.2H18.4l-2.1 3H34L22.5 28H1.2l5.7-7.2h11.6l2.4-3.4H2.1z"/><path fill="#b4d8ff" d="M30.2 22h7.1L31.8 29h-7.1z"/></svg>
    <span className="wordmark" aria-hidden="true">SPORTVERSE</span>
  </span>
}

export function Crest({ coral = false, clubId }: { coral?: boolean; clubId?: string }) {
  if (clubId && clubId !== 'forest-demo' && clubId !== 'coral-demo') {
    const club = getClub(clubId)
    return <span className={'team-mark ' + clubId} aria-hidden="true">{club.shortName}</span>
  }
  return <svg width="44" height="48" aria-hidden="true" viewBox="0 0 50 54" fill="none">
    {coral ? <>
      <path d="m25 2 20 7-2 21c-.7 9-10 17-18 21C16 47 7 39 6.5 30L5 9z" fill="#f49a75" stroke="#ffdfb9" strokeWidth="2"/>
      <path d="m25 6 16 5.5-1.4 18c-.6 7.2-7.5 13.7-14.6 17.6-7.5-4.1-14-10.4-14.6-17.6L9 11.5z" stroke="#814535" strokeWidth="1.4"/>
      <path d="M11 21h9l7-10h5l-7.1 10H30l7-10h3l-.5 6L32 27H16l-4.2 6z" fill="#fff3d7"/><path d="M17 36h16l-8 6z" fill="#834831"/>
    </> : <>
      <path d="m25 2 20 7-2 21c-.7 9-10 17-18 21C16 47 7 39 6.5 30L5 9z" fill="#40a480" stroke="#caedbc" strokeWidth="2"/>
      <path d="m25 6 16 5.5-1.4 18c-.6 7.2-7.5 13.7-14.6 17.6-7.5-4.1-14-10.4-14.6-17.6L9 11.5z" stroke="#105a46" strokeWidth="1.4"/>
      <path d="m25 11 8 12h-4l8 10H13l8-10h-4z" fill="#f3f2cc"/><path d="M23 34h4v6h-4z" fill="#f3f2cc"/>
    </>}
  </svg>
}
