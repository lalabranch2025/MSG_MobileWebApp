"""Render SportVerse's authored demo matches. Requires Pillow, NumPy and FFmpeg on PATH.

Run: python scripts/build-match.py --stadium anfield
Use --stadium tottenham for the reverse fixture, old-trafford for United v Liverpool,
emirates for Arsenal v Tottenham;
north-end preserves the legacy demo.
Field coordinates are metres, measured from the far left corner of the pitch.
"""
import argparse
import json
import math
import os
import random
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
arguments = argparse.ArgumentParser(description=__doc__)
arguments.add_argument('--stadium', choices=['north-end', 'anfield', 'tottenham', 'old-trafford', 'emirates'], default='north-end')
STADIUM_ID = arguments.parse_args().stadium
# Read the same registry used by the server and UI so media names and timing stay aligned.
metadata_script = """
import { getMatch } from './shared/match.ts';
import { getClub } from './shared/clubs.ts';
import { getStadium } from './shared/stadiums.ts';
const stadium = getStadium(process.argv[1]);
const match = getMatch(stadium.matchId);
console.log(JSON.stringify({ match, home: getClub(match.homeClubId), away: getClub(match.awayClubId) }));
"""
METADATA = json.loads(subprocess.check_output(
    ['node', '--import', 'tsx', '--input-type=module', '-e', metadata_script, STADIUM_ID],
    cwd=ROOT, text=True, encoding='utf-8'))
MATCH = METADATA['match']
END, GOAL = MATCH['duration'], MATCH['goalAt']
WIDTH, HEIGHT, FPS = 960, 540, 24
PAN_W, PAN_H = 2080, 900
def shirt(club):
    # Authored cream away kit avoids a red/red clash in the United demonstration.
    if STADIUM_ID == 'old-trafford' and club['id'] == 'liverpool':
        return '#f5e8b8'
    return club['accent'] if club['id'] == 'tottenham' else club['color']


HOME, AWAY = ('#58e0b0', '#ff826c') if STADIUM_ID == 'north-end' else (shirt(METADATA['home']), shirt(METADATA['away']))
VENUE_LABEL = {'north-end': 'NORTH END', 'anfield': 'ANFIELD', 'tottenham': 'TOTTENHAM', 'old-trafford': 'OLD TRAFFORD', 'emirates': 'EMIRATES'}[STADIUM_ID]
CHALK = '#c9ead0'


def font(size, bold=True):
    options = ['arialbd.ttf', 'DejaVuSans-Bold.ttf'] if bold else ['arial.ttf', 'DejaVuSans.ttf']
    for name in options:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def ground(x, y, height=0):
    depth = y / 68
    offset = 451 * depth + 165 * depth ** 2
    return (round(PAN_W / 2 + (x - 52.5) * (12.6 + 4.1 * offset / 616)),
            round(213 + offset - height * (12 + 4 * depth)))


def pitch_polygon(d, points, fill):
    d.polygon([ground(x, y) for x, y in points], fill=fill)


def stripe(d, points, color=CHALK, width=3):
    d.line([ground(x, y) for x, y in points], fill=color, width=width)


def arc(d, x, y, radius, start=0, end=360):
    angles = np.radians(np.linspace(start, end, 80))
    stripe(d, [(x + radius * math.cos(a), y + radius * math.sin(a)) for a in angles])


def stadium():
    rng = random.Random(482)
    image = Image.new('RGB', (PAN_W, PAN_H), '#142b3c')
    d = ImageDraw.Draw(image)
    for row in range(8):
        sy = 42 + row * 13
        d.rectangle((0, sy, PAN_W, sy + 11), fill=['#1a2d40', '#22384a'][row % 2])
        for x in range(-8, PAN_W, 8):
            cx, cy = x + rng.randint(-2, 2), sy + rng.randint(1, 4)
            coat = rng.choice(['#60737d', '#2e484e', '#56616a', '#3b5360', '#57786f', '#9d7975', '#314c60'])
            d.ellipse((cx, cy, cx + 3, cy + 3), fill='#849293')
            d.rectangle((cx - 1, cy + 3, cx + 4, cy + 7), fill=coat)
    for x in range(38, PAN_W, 175):
        d.polygon([(x + 18, 21), (x + 27, 21), (x + 11, 146), (x - 7, 146)], fill='#263c48')
        for y in range(51, 145, 13):
            d.line((x + 17 - (y - 40) * .17, y, x + 24 - (y - 40) * .12, y), fill='#58747e', width=2)
    d.rectangle((0, 8, PAN_W, 30), fill='#112131')
    for x in range(0, PAN_W, 45):
        d.rounded_rectangle((x, 22, x + 29, 26), radius=2, fill='#e5eff0')
    d.rectangle((0, 145, PAN_W, 152), fill='#799eaa')
    d.rectangle((0, 152, PAN_W, 181), fill='#122740')
    for x in range(-50, PAN_W, 292):
        d.polygon([(x, 175), (x + 13, 157), (x + 26, 157), (x + 12, 175)], fill='#71e4b0')
        d.text((x + 34, 155), 'SPORTVERSE   /   ' + VENUE_LABEL, fill='#cfe3ed', font=font(15))
    d.rectangle((0, 181, PAN_W, PAN_H), fill='#294e48')
    for x in [-5.5, 110.5]:
        # Low perimeter parapet behind the goals.
        for y in range(0,68,4):
            corners=[ground(x,y,0),ground(x,y+3.85,0),ground(x,y+3.85,1.1),ground(x,y,1.1)]
            d.polygon(corners, fill='#235d62' if y%12 else '#4c837c')
            d.line(corners[2:],fill='#a6c4b0',width=2)
    for n in range(14):
        a, b = n * 7.5, (n + 1) * 7.5
        pitch_polygon(d, [(a, -1.7), (b, -1.7), (b, 70), (a, 70)], ['#338365', '#388c68'][n % 2])
    # Ground grain and broad floodlight falloff remain fixed as the camera tracks.
    data = np.asarray(image).copy()
    yy, xx = np.mgrid[:PAN_H, :PAN_W]
    falloff = np.maximum(0, 1 - ((xx - 1180) / 1450) ** 2 - ((yy - 430) / 730) ** 2)
    grain = np.random.default_rng(21).normal(0, .95, (PAN_H, PAN_W))
    adjustment = np.where(yy > 180, falloff * 8 + grain - 3, 0)
    image = Image.fromarray(np.clip(data + adjustment[:, :, None], 0, 255).astype('uint8'))
    d = ImageDraw.Draw(image)
    stripe(d, [(0, 0), (105, 0), (105, 68), (0, 68), (0, 0)])
    stripe(d, [(52.5, 0), (52.5, 68)])
    arc(d, 52.5, 34, 9.15)
    for left in [True, False]:
        side, sign = (0, 1) if left else (105, -1)
        for dx, dy in [(16.5, 20.16), (5.5, 9.16)]:
            stripe(d, [(side, 34 - dy), (side + sign * dx, 34 - dy),
                       (side + sign * dx, 34 + dy), (side, 34 + dy)])
        arc(d, side + sign * 11, 34, 9.15, -53 if left else 127, 53 if left else 233)
        for y in [0, 68]:
            sx, sy = ground(side, y)
            d.line((sx, sy, sx, sy - 18), fill='#e9ddbe', width=2)
            d.polygon([(sx, sy - 20), (sx + 12, sy - 17), (sx, sy - 13)], fill='#ffac67')
        draw_goal(d, side, -sign)
    for x in (11, 52.5, 94):
        sx, sy = ground(x, 34)
        d.ellipse((sx - 3, sy - 2, sx + 3, sy + 2), fill=CHALK)
    return image


def draw_goal(d, line, direction):
    back = line + direction * 2.0
    lo, hi, bar = 30.34, 37.66, 2.44
    def net(points, color, width):
        d.line([ground(*point) for point in points], fill=color, width=width)
    for y in np.linspace(lo, hi, 17):
        net([(line, y, bar), (back, y, bar * .79), (back, y, 0)], '#9abcb6', 1)
    for h in np.linspace(0, bar * .79, 7):
        net([(back, lo, h), (back, hi, h)], '#a3c4b9', 1)
    for y in [lo, hi]:
        net([(line, y, 0), (back, y, 0), (back, y, bar * .79), (line, y, bar)], '#cad9d5', 2)
        net([(line, y, 0), (line, y, bar)], '#f4f5ed', 4)
    net([(line, lo, bar), (line, hi, bar)], '#f3f6ee', 4)


# The possession timeline and each player's movement track use the same world space.
# The action clock is authored around 40s; scaling keeps contact with the configured goal.
TRACKS = {
    'F10': [(0,52.5,34),(3,52.5,34),(11,59,37),(17,64,35),(22,69,37),(29,72,42),(34,80,36),(39,88,32),(44,95,31)],
    'F8': [(0,46,40),(4,48,40),(8,51,42),(15,57,42),(23,69,39),(33,78,42),(40,89,44),(46,94,35)],
    'F7': [(0,39,23),(7,50,23),(10,55,21),(16,63,18),(22,71,21),(30,82,20),(37,88,22),(44,95,31)],
    'F11': [(0,44,49),(10,51,49),(20,66,51),(26,73,52),(31,81,49),(39,87,46),(46,94,35)],
    'F9': [(0,48,33),(10,57,30),(24,73,32),(31,82,33),(35,88,37),(39,94.5,38),(40,95,37),(46,95,32)],
}
ROSTERS = {'F': [(1,4,34),(2,28,12),(3,26,50),(4,29,28),(5,29,40),(6,37,34),(7,39,23),(8,46,40),(9,48,33),(10,52.5,34),(11,44,49)],
           'C': [(1,102,34),(2,76,10),(3,76,57),(4,79,26),(5,80,41),(6,64,33),(7,60,16),(8,62,46),(9,55,32),(10,57,39),(11,58,56)]}
PASSES = [(0,'F10'),(2.2,'F10'),(3.6,'F8'),(8.1,'F8'),(10,'F7'),(15.5,'F7'),
          (17.2,'F10'),(21.2,'F10'),(23,'F8'),(24.6,'F8'),(26.4,'F11'),(31.5,'F11'),(33.4,'F9'),(39,'F9')]
KITS = {'F':(HOME,'#255952','#19483e'),'C':(AWAY,'#a44949','#653c47'),
        'FG':('#f3d586','#95764f','#5d5747'),'CG':('#ffda64','#c3993f','#665a38')}
if STADIUM_ID != 'north-end':
    for key, team in [('F', METADATA['home']), ('C', METADATA['away'])]:
        shadow = '#aab5c6' if team['id'] == 'tottenham' else '#8d1027'
        shorts = team['color']
        if STADIUM_ID == 'old-trafford':
            shadow = '#8d201b' if key == 'F' else '#b4a46d'
            shorts = '#f2eeea' if key == 'F' else '#263443'
        if STADIUM_ID == 'emirates' and key == 'F':
            # Arsenal's red shirt over white shorts; Tottenham keeps white over navy.
            shadow, shorts = '#9a0710', '#f4f1ea'
        KITS[key] = (shirt(team), shadow, shorts)


def lerp(a, b, t):
    return a + (b - a) * t


def sample(track, t):
    for a, b in zip(track, track[1:]):
        if t <= b[0]:
            pct = min(1, max(0, (t - a[0]) / (b[0] - a[0])))
            return lerp(a[1], b[1], pct), lerp(a[2], b[2], pct)
    return track[-1][1:]


def players_at(t):
    after = t >= 47
    positions = {}
    for team, roster in ROSTERS.items():
        for num, ox, oy in roster:
            key = f'{team}{num}'
            if not after and key in TRACKS:
                pos = sample(TRACKS[key], t)
            elif after and key in ('C9','C10','C8'):
                route = {'C9':[(47,52.5,34),(50,52.5,34),(60,41,30)],
                         'C10':[(47,56,40),(51,56.3,40),(56,50,42),(60,45,39)],
                         'C8':[(47,59,47),(52,57,48),(56,54,47),(60,48,45)]}[key]
                pos = sample(route, t)
            elif num == 1:
                pos = (ox + (1.1 * math.sin(t * .48)), oy + 2.4 * math.sin(t * .22)) if team == 'F' else sample(
                    [(0,102,34),(26,101.8,34.4),(35,101,35),(39,101.6,35.4),(40,103,34.4),
                     (41.8,104,35),(45,103.8,34),(47,101.7,34),(60,102,34)], t)
            else:
                wave = math.sin(t * .32 + num * 1.8)
                progress = max(0, t - 3) / 37 if not after else -(t - 47) / 20
                push = (20 if team == 'F' else 15) * min(1, progress)
                pos = (min(99, ox + push + 1.2 * wave), oy + 2.4 * math.sin(t * .25 + num))
            positions[key] = pos
    return positions


def ball_at(t, positions):
    def at_foot(key):
        x, y = positions[key]
        return x + (.58 if key[0] == 'F' else -.58) + .15 * math.sin(t * 9), y + .27
    if t >= 47:
        signals = [(47,'C9'), (49.4,'C9'), (50.4,'C10'), (54.8,'C10'), (56.2,'C8'), (60,'C8')]
    elif t < 39:
        signals = PASSES
    elif t < 40:
        pct = t - 39
        x, y = sample(TRACKS['F9'],39)
        return lerp(x + .58, 105, pct), lerp(y + .27, 32.2, pct), .23 + 1.65 * math.sin(pct * math.pi * .75)
    else:
        return min(106.65, 105 + (t - 40) * 10), 32.2, max(.21, 1.4 - (t - 40) * 4)
    for (a, first), (b, second) in zip(signals, signals[1:]):
        if t <= b:
            ax, ay = at_foot(first)
            if first == second:
                return ax, ay, .21 + .09 * abs(math.sin(t * 8))
            bx, by = at_foot(second)
            pct = (t - a) / (b - a)
            return lerp(ax, bx, pct), lerp(ay, by, pct), .21 + .75 * math.sin(math.pi * pct)
    return *at_foot(signals[-1][1]), .21


JERSEY_FONT = font(8)
def athlete(d, name, pos, t, left, top):
    x, y = pos
    sx, sy = ground(x, y)
    sx -= left
    sy -= top
    number = int(name[1:])
    shirt, shade, shorts = KITS[name[0] + ('G' if number == 1 else '')]
    scale = .84 + y / 140
    gait = math.sin(t * 8.7 + number * 1.5) * 2.3
    raise_arms = name in TRACKS and 40.15 < t < 46
    skin = ['#ecc99a','#c68b68','#986c56','#774e42'][number % 4]
    def xy(px, py): return sx + round(px * scale), sy + round(py * scale)
    def line(pts, color, width): d.line([xy(*pair) for pair in pts],fill=color,width=max(1,round(width*scale)))
    def poly(pts, color): d.polygon([xy(*pair) for pair in pts],fill=color)
    d.ellipse((*xy(-5,-2), *xy(11,3)),fill='#396e58')
    for side in [-1,1]:
        step = side * gait
        line([(side*2,-9),(side*2+step,-5),(side*2+step*.65,-1)],skin,2.7)
        line([(side*2+step,-5),(side*2+step*.65,-1)],shirt,2.5)
        line([(side*2+step*.65,-1),(side*2+step*.65+1.5,0)],'#23393c',2.8)
        hand = (-23 if raise_arms else -12 - step*.6)
        line([(side*3.4,-18),(side*5.2,-17 if not raise_arms else -20),(side*6.6,hand)],skin,2.5)
        line([(side*3,-19),(side*4.8,-17 if not raise_arms else -21)],shirt,3.5)
    poly([(-3.7,-12),(3.8,-12),(3.8,-8),(.4,-8),(0,-10),(-.5,-8),(-4,-8)],shorts)
    poly([(-4.1,-19),(-1.5,-20),(1.6,-20),(4.2,-19),(3.8,-11),(-3.5,-11)],shirt)
    line([(-3.5,-18),(-3.3,-12)],shade,1.2)
    if scale>.90: d.text(xy(0,-15.5),str(number),font=JERSEY_FONT,fill='#16393d',anchor='mm',stroke_width=0)
    d.ellipse((*xy(-2.8,-25.4),*xy(2.7,-19.5)),fill=skin)
    d.pieslice((*xy(-2.9,-25.8),*xy(2.7,-20.2)),180,344,fill='#352d30')


TEAM_FONT, SCORE_FONT, CLOCK_FONT = font(19),font(19),font(14)
def graphics(frame, seconds):
    d = ImageDraw.Draw(frame)
    x,y=26,22
    # The scorebug is embedded in the original programme and is shared by both views.
    d.rectangle((x,y,x+188,y+30),fill='#12212d')
    d.rectangle((x,y,x+4,y+30),fill=HOME)
    d.rectangle((x+185,y,x+189,y+30),fill=AWAY)
    d.rectangle((x+65,y,x+125,y+30),fill='#edf3e9')
    d.text((x+35,y+15),MATCH['home'][:3],font=TEAM_FONT,anchor='mm',fill='#edf6f0')
    d.text((x+94,y+15),'1 : 0' if seconds>=GOAL else '0 : 0',font=SCORE_FONT,anchor='mm',fill='#132533')
    d.text((x+154,y+15),MATCH['away'][:3],font=TEAM_FONT,anchor='mm',fill='#fff2e9')
    d.rectangle((x,y+31,x+87,y+51),fill='#203646')
    d.text((x+43,y+42),f'67:{int(seconds):02d}',font=CLOCK_FONT,anchor='mm',fill='#e1e9ec')
    if GOAL <= seconds < GOAL+3.4:
        d.rectangle((x+88,y+31,x+189,y+51),fill='#68dfae')
        d.text((x+139,y+42),'GOAL',font=CLOCK_FONT,anchor='mm',fill='#12372c')
    d.rounded_rectangle((WIDTH-115,22,WIDTH-26,47),3,fill='#182a38')
    d.text((WIDTH-71,35),'SV DEMO',font=CLOCK_FONT,anchor='mm',fill='#e4ebed')


def frame_at(seconds, plate):
    # Opening takes the configured interval, then the restart fills the remainder.
    t = seconds / GOAL * 40 if seconds < GOAL else 40 + (seconds-GOAL) / (END-GOAL) * 20
    players = players_at(t)
    bx,by,bh = ball_at(t,players)
    shot = [(0,52,31),(4,50,32),(10,55,26),(16,62,25),(24,68,32),(30,77,40),
            (35,84,31),(40,94,30),(46.9,96,31)]
    cx,cy = sample(shot,t) if t<47 else sample([(47,52,31),(52,54,34),(60,47,36)],t)
    pan_x,pan_y=ground(cx,cy)
    crop_width = 1100 if t<32 or t>=47 else round(lerp(1100,970,min(1,(t-32)/7)))
    crop_height=round(crop_width*HEIGHT/WIDTH)
    left=max(0,min(PAN_W-crop_width,round(pan_x-crop_width*.50)))
    top=max(0,min(PAN_H-crop_height,round(pan_y-crop_height*.67)))
    frame=plate.crop((left,top,left+crop_width,top+crop_height))
    # Draw moving objects directly on the camera crop using world-coordinate translation.
    actors=ImageDraw.Draw(frame)
    for name,pos in sorted(players.items(),key=lambda item:item[1][1]):
        athlete(actors,name,pos,t,left,top)
    ball_x,ball_y=ground(bx,by,bh)
    gx,gy=ground(bx,by)
    ball_x-=left; ball_y-=top; gx-=left; gy-=top
    actors.ellipse((gx-2,gy-1,gx+4,gy+1),fill='#4f7665')
    actors.ellipse((ball_x-3,ball_y-3,ball_x+3,ball_y+3),fill='#fff9da',outline='#3f5150')
    actors.point((ball_x+1,ball_y),fill='#3d4c59')
    frame=frame.resize((WIDTH,HEIGHT),Image.Resampling.BILINEAR)
    graphics(frame,seconds)
    return frame


def crowd_audio(path):
    rate=32000
    rng=np.random.default_rng(400)
    time=np.arange(round(END*rate))/rate
    white=rng.normal(0,1,len(time))
    murmur=np.convolve(white,np.ones(19)/19,mode='same')
    swell=np.exp(-np.maximum(0,time-GOAL)/2.8) * (time>=GOAL)
    audio=(.12+.33*swell)*murmur + (.011+.025*swell)*white
    for i,base in enumerate([161,183,211,246,274]):
        wobble=np.sin(time*(1.5+i*.08)+i)*2.1
        phase=np.cumsum(2*np.pi*(base+wobble)/rate)
        audio+=np.sin(phase)*(.002+.008*swell)*(.5+.5*np.sin(time*(2.1+i*.17)+i))
    for hit in [2.2,8.1,15.5,21.2,24.6,31.5,39]:
        dt=np.maximum(0,time-hit*GOAL/40)
        audio+=.12*np.sin(2*np.pi*(85*dt+1.3*(1-np.exp(-dt*28))))*np.exp(-dt*29)*(dt>0)
    stereo=np.column_stack((audio,.93*np.roll(audio,14)+.05*murmur))
    fade=np.minimum(1,np.minimum(time*10,(END-time)*10))
    with wave.open(str(path),'wb') as fp:
        fp.setnchannels(2); fp.setsampwidth(2); fp.setframerate(rate)
        fp.writeframes((np.clip(stereo*fade[:,None],-1,1)*32767).astype('<i2').tobytes())


def main():
    ffmpeg=shutil.which('ffmpeg')
    if not ffmpeg: raise SystemExit('FFmpeg with libx264 and AAC is required.')
    output=ROOT/'client/public'/MATCH['src'].lstrip('/')
    output.parent.mkdir(parents=True,exist_ok=True)
    plate=stadium()
    with tempfile.TemporaryDirectory() as temp:
        work=Path(temp)
        crowd_audio(work/'crowd.wav')
        # Stage the final media beside the destination so replacement is atomic.
        with tempfile.NamedTemporaryFile(dir=output.parent,suffix='.mp4',delete=False) as f:
            draft=Path(f.name)
        cmd=[ffmpeg,'-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24',
             '-s',f'{WIDTH}x{HEIGHT}','-r',str(FPS),'-i','pipe:0','-i',str(work/'crowd.wav'),
             '-c:v','libx264','-profile:v','main','-pix_fmt','yuv420p','-preset','veryfast','-threads','3',
             '-crf','23','-g',str(FPS),'-c:a','aac','-b:a','64k','-movflags','+faststart',
             '-metadata',f"title=SportVerse demo — {MATCH['home']} v {MATCH['away']}",str(draft)]
        process=subprocess.Popen(cmd,stdin=subprocess.PIPE)
        try:
            for i in range(round(END*FPS)):
                process.stdin.write(frame_at(i/FPS,plate).tobytes())
            process.stdin.close()
            if process.wait()!=0: raise RuntimeError('FFmpeg did not finish the match encode.')
            os.replace(draft,output)
        finally:
            if process.poll() is None:
                process.kill(); process.wait()
            draft.unlink(missing_ok=True)
    print(f'{output.name}: {END}s, {WIDTH}x{HEIGHT}, {FPS} fps, {output.stat().st_size:,} bytes')


if __name__=='__main__':
    main()
