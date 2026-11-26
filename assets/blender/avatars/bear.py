"""The chosen bear avatar (concept A) wearing team kits that follow the clubs' real
2026-27 home kits in shape and colour: collar style and edge line, cuffs, side panels,
shorts hem, sock bands, back number. No crests, sponsors or maker marks.

Game file (npm run build:assets -- bear): body, polo collar, arm, thigh and calf as separate
meshes in their joint's space, every optional garment piece included, kit regions numbered
in _REGION so the game paints any team's kit and the player's fur colour (client/src/player/bearModel.ts).

Preview renders:
  npm run export:kits
  blender --background --factory-startup --python assets/blender/avatars/bear.py -- \
      --kits .cache/kits.json --teams liverpool,tottenham,manchester-united,arsenal \
      --outdir .cache/bear [--blend .cache/bear/bear.blend]

Renders front, back and a chest close-up per lineup and writes triangle counts.
Garment pieces follow the body surfaces: the collar is traced along the line where the
head meets the shirt, so it stays visible under the chin and at the nape.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import sv_avatar as av  # noqa: E402
import sv_assets as sv  # noqa: E402
from sv_avatar import INK, SHOE, SOLE, WHITE, Shape  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
parser = argparse.ArgumentParser()
parser.add_argument("--out", help="game GLB (build-assets mode)")
parser.add_argument("--report", help="JSON report (build-assets mode)")
parser.add_argument("--kits")
parser.add_argument("--teams")
parser.add_argument("--outdir")
parser.add_argument("--blend")
args = parser.parse_args(argv)

TORSO_C, TORSO_R = (0.0, 0.84, 0.0), (0.345, 0.365, 0.25)
HEAD_C, HEAD_R = (0.0, 1.39, 0.035), (0.43, 0.385, 0.345)
SHORTS_C, SHORTS_R = (0.0, 0.585, 0.0), (0.305, 0.175, 0.215)
SLEEVE_C, SLEEVE_R = (0.0, -0.07, 0.0), (0.115, 0.145, 0.13)
PAW_C, PAW_R = (0.0, -0.205, 0.007), (0.1, 0.115, 0.1)
SOCK_C, SOCK_R = (0.0, -0.026, 0.0), (0.1, 0.11, 0.095)
SHOE_C, SHOE_R = (0.0, -0.16, 0.048), (0.125, 0.09, 0.18)


def inside(centre, radii, point):
    return sum(((point[i] - centre[i]) / radii[i]) ** 2 for i in range(3)) - 1.0


def surface_point(centre, radii, angle, y, grow=0.0):
    """Point on an ellipsoid at height y in horizontal direction `angle`, pushed out by `grow`."""
    c, s = math.cos(angle), math.sin(angle)
    k = 1.0 - ((y - centre[1]) / radii[1]) ** 2
    if k <= 0:
        return None
    r = math.sqrt(k) / math.sqrt((c / radii[0]) ** 2 + (s / radii[2]) ** 2) + grow
    return (centre[0] + r * c, y, centre[2] + r * s)


def neckline(drop=0.0, grow=0.0, samples=28):
    """Where the shirt disappears into the head, lowered by `drop`, as a closed path."""
    path = []
    for i in range(samples):
        angle = 2 * math.pi * i / samples
        low, high = TORSO_C[1], TORSO_C[1] + TORSO_R[1] - 1e-4
        for _ in range(40):  # bisect: below the seam the shirt is outside the head
            mid = (low + high) / 2
            point = surface_point(TORSO_C, TORSO_R, angle, mid)
            if point and inside(HEAD_C, HEAD_R, point) > 0:
                low = mid
            else:
                high = mid
        path.append(surface_point(TORSO_C, TORSO_R, angle, low - drop, grow))
    return path


def band(shape, centre, radii, y_from, y_to, tint, seg=20, grow=1.012):
    """Band on a slightly larger copy of an ellipsoid between unit heights (hems, bands)."""
    shape.slice(centre, tuple(r * grow for r in radii), y_from, y_to, tint, seg)


def face(body):
    for s in (-1, 1):
        body.ellipsoid((s * 0.165, 1.46, 0.345), (0.042, 0.055, 0.028), INK, 10, 6)
        body.ellipsoid((s * 0.153, 1.479, 0.37), (0.014, 0.014, 0.006), WHITE, 6, 4)
    body.ellipsoid((0, 1.355, 0.415), (0.075, 0.046, 0.036), INK, 10, 6)
    body.ellipsoid((0.02, 1.371, 0.445), (0.02, 0.01, 0.006), WHITE, 6, 4)
    body.box((0, 1.265, 0.407), (0.012, 0.05, 0.012), INK, rot=(0.3, 0, 0))
    for s in (-1, 1):
        body.box((s * 0.034, 1.237, 0.393), (0.062, 0.012, 0.012), INK, rot=(0.3, 0, s * 0.45))


def bear(kit, every=False):
    """Parts for one kit. With `every`, all optional garment pieces are included (the game
    file), and the polo collar is a separate part either way."""
    def wanted(trim, base):
        return every or kit[trim] != kit[base]

    body = Shape()
    # Shirt, side panels and chest mark (low enough to clear polo flaps).
    body.ellipsoid(TORSO_C, TORSO_R, "shirt", 16, 10)
    if wanted("sidePanel", "shirt"):
        body.ellipsoid(TORSO_C, tuple(r * 1.008 for r in TORSO_R), "sidePanel", 20, 12,
                       keep=lambda p: abs(p.x) >= 0.7 and -0.72 <= p.y <= 0.4)
    body.ellipsoid((0.125, 0.885, 0.236), (0.042, 0.048, 0.012), "number", 8, 6, rot=(-0.2, 0.35, 0))
    body.number("7", (0, 0.84, -0.256), 0.32, "number", bold=0.03)
    # Collar: a ribbed band along the neckline with an edge line below it.
    body.tube(neckline(drop=0.012, grow=0.006, samples=24), 0.024, "collar", 4)
    if wanted("collarTrim", "collar"):
        body.tube(neckline(drop=0.04, grow=0.004, samples=24), 0.009, "collarTrim", 3)
    # Polo: fold-over flaps lying on the chest (trim showing as a rim underneath) and a placket.
    polo = Shape()
    for s in (-1, 1):
        polo.ellipsoid((s * 0.09, 0.99, 0.224), (0.092, 0.011, 0.058), "collarTrim", 8, 4, rot=(-1.15, 0, -s * 0.62))
        polo.ellipsoid((s * 0.088, 0.993, 0.228), (0.082, 0.011, 0.05), "collar", 8, 4, rot=(-1.15, 0, -s * 0.62))
    polo.box((0, 0.955, 0.241), (0.03, 0.09, 0.012), "collar", rot=(-0.45, 0, 0))
    polo.ellipsoid((0, 0.94, 0.25), (0.011, 0.011, 0.006), "collarTrim", 6, 4)
    # Shorts with a hem band.
    body.ellipsoid(SHORTS_C, SHORTS_R, "shorts", 14, 8)
    if wanted("shortsTrim", "shorts"):
        band(body, SHORTS_C, SHORTS_R, -0.72, -0.56, "shortsTrim", seg=20)
    # Head and face (concept A).
    body.ellipsoid(HEAD_C, HEAD_R, "fur", 20, 12)
    for s in (-1, 1):
        body.ellipsoid((s * 0.2, 1.285, 0.17), (0.14, 0.115, 0.13), "fur", 10, 6)
        body.ellipsoid((s * 0.315, 1.675, 0.0), (0.145, 0.145, 0.11), "fur", 12, 8)
        body.ellipsoid((s * 0.32, 1.68, 0.085), (0.08, 0.078, 0.04), "muzzle", 8, 6)
    body.ellipsoid((0, 1.295, 0.3), (0.2, 0.135, 0.125), "muzzle", 12, 8)
    face(body)
    body.ellipsoid((0, 0.56, -0.215), (0.07, 0.065, 0.06), "fur", 8, 6)

    # Arm: sleeve, cuff band at the sleeve end with an edge line above, paw with pad.
    arm = Shape().ellipsoid(SLEEVE_C, SLEEVE_R, "sleeves", 10, 8)
    arm.torus((0, -0.15, 0.002), (0.094, 0.106), 0.017, "cuff", 12, 4)
    if wanted("cuffTrim", "cuff"):
        arm.torus((0, -0.126, 0.0), (0.106, 0.12), 0.007, "cuffTrim", 12, 3)
    arm.ellipsoid(PAW_C, PAW_R, "fur", 10, 6).ellipsoid((0, -0.235, 0.09), (0.05, 0.05, 0.02), "muzzle", 6, 4)
    thigh = Shape().ellipsoid((0, -0.11, 0), (0.093, 0.14, 0.09), "fur", 8, 6)
    # Sock with a top band; boot with a light sole.
    calf = Shape().ellipsoid(SOCK_C, SOCK_R, "socks", 8, 8)
    if wanted("sockBand", "socks"):
        band(calf, SOCK_C, SOCK_R, 0.32, 0.62, "sockBand", seg=12, grow=1.03)
    calf.ellipsoid(SHOE_C, SHOE_R, SHOE, 10, 8)
    band(calf, SHOE_C, SHOE_R, -0.62, -0.38, SOLE, seg=14, grow=1.015)
    return {"body": body, "polo": polo, "arm": arm, "thigh": thigh, "calf": calf}


# Headwear chosen in the locker, in the body's space and sized to the head; the ears poke
# through. "cap" is the hat's main colour and "number" its accent; the game paints both
# from the supported club's prop colours (client/src/player/bearModel.ts, hatParts).
HAT_R = tuple(r * 1.04 for r in HEAD_R)


def hats():
    cap = (Shape()
           .ellipsoid(HEAD_C, HAT_R, "cap", 20, 16, keep=lambda p: p.y >= 0.55)
           .ellipsoid((0, 1.615, 0.37), (0.25, 0.022, 0.17), "cap", 16, 6)
           .ellipsoid((0, 1.79, 0.035), (0.042, 0.026, 0.042), "number", 8, 4))
    beanie = (Shape()
              .ellipsoid(HEAD_C, HAT_R, "cap", 20, 16, keep=lambda p: p.y >= 0.38))
    band(beanie, HEAD_C, HAT_R, 0.38, 0.56, "number", seg=24, grow=1.035)
    beanie.ellipsoid((0, 1.83, 0.035), (0.085, 0.08, 0.085), "number", 10, 8)
    bucket_r = tuple(r * 1.05 for r in HEAD_R)
    bucket = (Shape()
              .ellipsoid(HEAD_C, bucket_r, "cap", 20, 16, keep=lambda p: p.y >= 0.55)
              .ellipsoid((0, 1.6, 0.035), (0.6, 0.02, 0.52), "cap", 24, 6))
    band(bucket, HEAD_C, bucket_r, 0.56, 0.66, "number", seg=24, grow=1.03)
    return {"hat_cap": cap, "hat_beanie": beanie, "hat_bucket": bucket}


sv.reset()
if args.out:
    # Game file: each part in its joint's own space (body from the floor, arm from the
    # shoulder pivot, thigh from the hip, calf from the knee), regions tagged, not posed.
    from mathutils import Matrix  # noqa: E402
    parts = {**bear(av.NEUTRAL_KIT, every=True), **hats()}
    objects = []
    for name in ("body", "polo", "arm", "thigh", "calf", "hat_cap", "hat_beanie", "hat_bucket"):
        painter = av.Painter(av.NEUTRAL_KIT, tag_regions=True)
        painter.emit(parts[name], Matrix.Identity(4))
        objects.append(painter.finish("bear_" + name)[0])
    sv.export_glb(args.out, objects, attributes=True)
    sv.write_report(args.report, objects)
    print("BEAR GAME FILE", args.out)
    sys.exit(0)

out = Path(args.outdir)
out.mkdir(parents=True, exist_ok=True)
material = av.vertex_colour_material()
scene = av.night_stage()
with open(args.kits, encoding="utf-8") as handle:
    kits = json.load(handle)
teams = args.teams.split(",")
spacing, counts = 1.35, {}
for index, team in enumerate(teams):
    kit = kits[team]
    offset = (index - (len(teams) - 1) / 2) * spacing
    parts = bear(kit)
    if kit["collarStyle"] == "polo":
        parts["body"].items += parts["polo"].items
    counts[team] = av.build_avatar("bear_" + team, parts, kit, material, offset)[1]

# Blender coordinates: the bears face -Y (three.js +Z).
av.shoot(scene, out / "front.png", (1.2, -8.2, 2.1), (0, 0, 1.0))
av.shoot(scene, out / "back.png", (-1.2, 8.2, 2.6), (0, 0, 1.0))
scene.render.resolution_x, scene.render.resolution_y = 2000, 560
av.shoot(scene, out / "chest.png", (0.6, -6.2, 1.15), (0, 0, 0.95), lens=85)
with open(out / "stats.json", "w", encoding="utf-8") as handle:
    json.dump({"triangles": counts, "teams": teams, "blender": bpy.app.version_string}, handle, indent=2)
if args.blend:
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(args.blend).resolve()))
print("BEAR", json.dumps(counts))
