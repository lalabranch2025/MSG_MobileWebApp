import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import { getClub } from '../../../../shared/clubs';
import type { MatchDefinition } from '../../../../shared/match';

/**
 * LED creatives for the pitch-side boards and the upper-tier bands. Apart from the Coupang
 * Play entries (this demo's host service, drawn as plain text — no official logo file), every
 * brand is invented. To use a partner's real creative, add `image` (a 1024×128 PNG under
 * client/public/ads/) — it replaces the drawn text once the image has loaded.
 */
export interface AdCreative {
  id: string;
  title: string;
  line: string;
  background: string;
  accent: string;
  text?: string;
  image?: string;
}

export const AD_CREATIVES: readonly AdCreative[] = [
  { id: 'coupang-play', title: 'COUPANG PLAY', line: '함께 보는 프리미어리그', background: '#111318', accent: '#3d8bff' },
  { id: 'sportverse', title: 'SPORTVERSE', line: '함께 보면 더 뜨겁다', background: '#0c1b33', accent: '#3fd3e8' },
  { id: 'kickwave', title: 'KICKWAVE 5G', line: '경기장 어디서나 끊김 없이', background: '#2b1460', accent: '#b78cff' },
  { id: 'daily-roast', title: 'DAILY ROAST', line: '하프타임엔 따뜻한 한 잔', background: '#3a2216', accent: '#f0c98a' },
  { id: 'respect', title: 'RESPECT', line: '모두를 위한 경기장', background: '#f2f4f6', accent: '#1c2c5a', text: '#1c2c5a' },
  { id: 'coupang-play-watch', title: '쿠팡플레이', line: '지금 친구와 같이 보기', background: '#f5f7fa', accent: '#1f6fe5', text: '#111318' },
  { id: 'tempo-run', title: 'TEMPO RUN', line: '달리는 모든 순간', background: '#0b0d0f', accent: '#7cf06a' },
  { id: 'matchday-pass', title: 'MATCHDAY PASS', line: '초대 링크 하나로 같이 관람', background: '#e8602c', accent: '#fff1d6' },
  { id: 'terrace-bank', title: 'TERRACE BANK', line: '팬과 함께하는 생활 금융', background: '#0d4a4f', accent: '#9fe3d6' },
];

/** Atlas geometry: one 1024×128 row per creative plus the goal row, with padding against mip bleed. */
export const AD_TILE = { width: 1024, height: 128, pad: 4 } as const;
export const adRowHeight = AD_TILE.height + AD_TILE.pad * 2;

function drawCreative(c: CanvasRenderingContext2D, creative: AdCreative, top: number) {
  const { width, height } = AD_TILE;
  c.save();
  c.translate(0, top);
  c.fillStyle = creative.background; c.fillRect(0, -AD_TILE.pad, width, height + AD_TILE.pad * 2);
  c.fillStyle = creative.accent; c.fillRect(0, 0, 18, height); c.fillRect(width - 18, 0, 18, height);
  c.fillStyle = creative.text ?? '#ffffff';
  c.textBaseline = 'middle'; c.textAlign = 'left';
  c.font = '900 64px Arial, "Malgun Gothic", sans-serif';
  c.fillText(creative.title, 56, height / 2 + 2, 520);
  c.fillStyle = creative.accent; c.textAlign = 'right';
  c.font = '700 34px Arial, "Malgun Gothic", sans-serif';
  c.fillText(creative.line, width - 52, height / 2 + 2, 400);
  c.restore();
}

function drawGoal(c: CanvasRenderingContext2D, match: MatchDefinition, top: number) {
  const home = getClub(match.homeClubId);
  const { width, height } = AD_TILE;
  c.save();
  c.translate(0, top);
  c.fillStyle = home.color; c.fillRect(0, -AD_TILE.pad, width, height + AD_TILE.pad * 2);
  c.fillStyle = home.accent;
  for (let x = -40; x < width; x += 80) c.fillRect(x, 0, 30, height);
  c.fillStyle = home.color; c.fillRect(150, 10, width - 300, height - 20);
  c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = '900 76px Arial, sans-serif';
  c.fillText('GOAL!  ' + match.home, width / 2, height / 2 + 3, width - 340);
  c.restore();
}

/** Builds the LED atlas: creatives in list order, then the goal row for this match's home club. */
export function createAdAtlas(match: MatchDefinition, creatives: readonly AdCreative[] = AD_CREATIVES) {
  const rows = creatives.length + 1;
  const canvas = document.createElement('canvas');
  canvas.width = AD_TILE.width; canvas.height = rows * adRowHeight;
  const c = canvas.getContext('2d')!;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 8;
  creatives.forEach((creative, row) => drawCreative(c, creative, row * adRowHeight + AD_TILE.pad));
  drawGoal(c, match, creatives.length * adRowHeight + AD_TILE.pad);
  creatives.forEach((creative, row) => {
    if (!creative.image) return;
    const image = new Image();
    image.onload = () => {
      c.drawImage(image, 0, row * adRowHeight + AD_TILE.pad, AD_TILE.width, AD_TILE.height);
      texture.needsUpdate = true;
    };
    image.src = creative.image;
  });
  return { texture, rows, goalRow: creatives.length };
}
