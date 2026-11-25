import { CanvasTexture, SRGBColorSpace } from 'three';

// Pub signs shared by the pub scene and its front in the stadium cities.
export const FONT = 'Arial, "Malgun Gothic", sans-serif';

export function canvasTexture(width: number, height: number, paint: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  paint(canvas.getContext('2d')!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace; texture.anisotropy = 4;
  return texture;
}

export function signBoard(text: string, { width = 1024, height = 128, background, color, size = 76 }: { width?: number; height?: number; background: string; color: string; size?: number }) {
  return canvasTexture(width, height, c => {
    c.fillStyle = background; c.fillRect(0, 0, width, height);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `800 ${size}px Georgia, "Times New Roman", ${FONT}`; c.fillStyle = color; c.fillText(text, width / 2, height / 2 + 4, width - 40);
  });
}

// The hanging sign: a corner flag on a green field with the name below.
export function hangingSign() {
  return canvasTexture(256, 288, c => {
    c.fillStyle = '#1f4a3a'; c.fillRect(0, 0, 256, 288);
    c.strokeStyle = '#c9a045'; c.lineWidth = 10; c.strokeRect(5, 5, 246, 278);
    c.fillStyle = '#e9dfc6'; c.fillRect(70, 40, 8, 150);
    c.fillStyle = '#d9a82b'; c.beginPath(); c.moveTo(78, 42); c.lineTo(178, 72); c.lineTo(78, 102); c.closePath(); c.fill();
    c.strokeStyle = '#e9dfc6'; c.lineWidth = 4; c.beginPath(); c.arc(78, 190, 60, -Math.PI / 2, 0); c.stroke();
    c.fillStyle = '#c9a045'; c.textAlign = 'center'; c.font = `700 30px Georgia, ${FONT}`;
    c.fillText('THE CORNER', 128, 228); c.fillText('FLAG', 128, 262);
  });
}
