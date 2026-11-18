import { useEffect, useMemo } from 'react';
import { CanvasTexture, SRGBColorSpace } from 'three';
import { getClub } from '../../../../shared/clubs';
import type { StadiumDefinition } from '../../../../shared/stadiums';
import type { StadiumTheme } from './geometry';

const noRaycast = () => {};
const size = 1024;

function artwork(paint: (context: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  paint(context);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function circle(context: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
}

function label(context: CanvasRenderingContext2D, text: string, x: number, y: number, pixels: number, color: string) {
  context.fillStyle = color;
  context.font = `700 ${pixels}px Arial, "Malgun Gothic", sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, x, y, 780);
}

function footprints(context: CanvasRenderingContext2D, x: number, y: number, color: string) {
  context.fillStyle = color;
  for (const side of [-1, 1]) {
    context.save();
    context.translate(x + side * 12, y);
    context.rotate(side * 0.10);
    context.beginPath();
    context.roundRect(-7, -16, 14, 32, 7);
    context.fill();
    context.restore();
  }
}

function photoArtwork(stadium: StadiumDefinition, theme: StadiumTheme) {
  const club = getClub(stadium.clubId);
  return artwork(context => {
    // An inlaid medallion leaves the walking surface entirely flat. The large
    // monogram follows the club marks already used in the app's match cards.
    context.fillStyle = '#172637';
    circle(context, 512, 512, 440); context.fill();
    context.strokeStyle = theme.primary;
    context.lineWidth = 28;
    circle(context, 512, 512, 420); context.stroke();
    context.strokeStyle = club.accent;
    context.lineWidth = 3;
    circle(context, 512, 512, 393); context.stroke();

    // Four camera-frame corners read as a photo spot without adding a button.
    context.strokeStyle = club.accent;
    context.lineWidth = 10;
    context.lineCap = 'square';
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const x = 512 + sx * 360, y = 512 + sy * 360;
        context.beginPath();
        context.moveTo(x - sx * 80, y);
        context.lineTo(x, y);
        context.lineTo(x, y - sy * 80);
        context.stroke();
      }
    }

    label(context, club.name.toUpperCase(), 512, 232, 53, '#f4eddb');
    context.beginPath();
    context.moveTo(512, 292);
    context.lineTo(651, 333);
    context.lineTo(639, 467);
    context.bezierCurveTo(632, 540, 563, 582, 512, 607);
    context.bezierCurveTo(461, 582, 392, 540, 385, 467);
    context.lineTo(373, 333);
    context.closePath();
    context.fillStyle = theme.primary; context.fill();
    context.lineWidth = 7; context.strokeStyle = club.accent; context.stroke();
    label(context, club.shortName, 512, 438, club.shortName.length > 3 ? 83 : 104, '#fff9e9');
    context.fillStyle = club.accent;
    context.fillRect(464, 518, 96, 5);
    label(context, 'HOME', 512, 554, 23, '#fff9e9');

    // Three positions span less than 2m, keeping friends within full voice range.
    for (const x of [362, 512, 662]) {
      context.strokeStyle = '#f2e5c181'; context.lineWidth = 2;
      circle(context, x, 697, 37); context.stroke();
      footprints(context, x, 697, '#f7ecd2');
    }
    label(context, 'PHOTO SPOT', 512, 794, 51, '#fff7e1');
    label(context, '포토존', 512, 849, 30, '#c9d1d7');
  });
}

function meetingArtwork(stadium: StadiumDefinition, theme: StadiumTheme) {
  const club = getClub(stadium.clubId);
  return artwork(context => {
    context.fillStyle = '#263745e0';
    circle(context, 512, 512, 430); context.fill();
    context.strokeStyle = theme.primary; context.lineWidth = 22;
    circle(context, 512, 512, 408); context.stroke();
    context.strokeStyle = '#e7d9b387'; context.lineWidth = 4;
    // Open arcs make the gathering circle feel permeable from every side.
    for (let part = 0; part < 4; part++) {
      context.beginPath();
      context.arc(512, 512, 373, part * Math.PI / 2 + 0.13, (part + 1) * Math.PI / 2 - 0.13);
      context.stroke();
    }
    label(context, 'MEET HERE', 512, 250, 62, '#f1ead8');
    label(context, '친구 만남', 512, 324, 34, '#cbd5db');

    // Four small standing marks form a compact group; neither furniture nor
    // click targets are needed to meet and speak using the existing controls.
    for (const x of [363, 661]) {
      for (const y of [458, 694]) {
        context.fillStyle = '#d9c6971f';
        circle(context, x, y, 44); context.fill();
        context.strokeStyle = '#e7d9b395'; context.lineWidth = 3;
        circle(context, x, y, 44); context.stroke();
        footprints(context, x, y, '#f0e6d3');
      }
    }
    context.strokeStyle = club.accent; context.lineWidth = 5;
    circle(context, 512, 576, 55); context.stroke();
    label(context, club.shortName, 512, 579, club.shortName.length > 3 ? 29 : 36, '#f5ebd3');
    label(context, 'TOGETHER AT HOME', 512, 804, 32, '#cbd5db');
  });
}

export default function ClubPlaza({ stadium, theme }: { stadium: StadiumDefinition; theme: StadiumTheme }) {
  const plaza = stadium.layout.plaza;
  const textures = useMemo(() => ({
    photo: photoArtwork(stadium, theme), meet: meetingArtwork(stadium, theme),
  }), [stadium, theme]);
  useEffect(() => () => { textures.photo.dispose(); textures.meet.dispose(); }, [textures]);
  if (!plaza) return null;
  return <group name="club-plaza">
    {(['photo', 'meet'] as const).map(kind => {
      const area = plaza[kind];
      return <mesh key={kind} name={kind === 'photo' ? 'club-photo-zone' : 'friends-meeting-zone'}
        raycast={noRaycast} position={[area.x, 0.055, area.z]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[area.radius * 2.2, area.radius * 2.2]}/>
        <meshBasicMaterial map={textures[kind]} transparent depthWrite={false} toneMapped={false}
          polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1}/>
      </mesh>;
    })}
  </group>;
}
