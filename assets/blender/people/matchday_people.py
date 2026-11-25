"""Matchday people: crew, nearby jointed fans and distant seated fans (phase 4).

Every mesh is one rigid part in its joint's frame, so the game's pose code is unchanged
(client/src/world/atmosphere/crewGeometry.ts CREW_RIG, crowdRigParts.ts RIG_PARTS):
  torso at the hip joint (0.745 m above the floor when standing), head at the neck
  (0.49 m above the hips), arm at the shoulder (+-0.29, 0.425 above the hips), thigh at
  the hip (+-0.12) and shin at the knee (0.34 m below the hip). Props use the frame they
  follow (torso, or the tripod pan pivot). Distant fans are whole seated figures from the
  tread, like createFanGeometry(seated, distant).

Shapes are lofts of rounded rings along y (three.js space), built here vertex by vertex
so a rebuild always gives the same file. No skin, no materials: the game draws them with
its Lambert fade material.

Colours:
- Crew parts carry real linear vertex colours.
- Crowd parts ("crowd_*", "fan_far_*") carry `_SLOT` (crowdOutfits.ts SLOT, -1 = keep the
  vertex colour) and store the slot's shade (crowdShade) in the vertex colour's grey, so
  each fan's twelve colours still come from the palette attributes.

Style: heads are HEAD (1.45) times a realistic head with two ink eyes and no nose, about
four heads tall, to sit beside the big-headed bear avatars.

Budgets (checked by client/src/world/atmosphere/peopleModel.test.ts): a nearby fan with
its worst attachment set <= 600 triangles, a distant fan <= 40 at rest, a crew member
<= 1,500.
"""
import math
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import sv_assets as sv  # noqa: E402

args = sv.options()
sv.reset()

# crowdOutfits.ts SLOT
SLOT = dict(shirt=0, accent=1, sleeve=2, trousers=3, shoes=4, skin=5, hair=6, club=7,
            hat=8, hatAccent=9, scarf=10, scarfAccent=11)
FIXED = -1
# Heads are 1.45x a realistic head (about four heads tall), closer to the big-headed bear
# avatars and to casual metaverse NPCs. Everything in the head frame (skull, hair, eyes,
# hats, headsets) scales about the neck joint together, so hats still fit; the neck does not.
HEAD = 1.45
INK = "#2a2522"


def head_space(offset=0.0):
    return lambda p: (p[0] * HEAD, offset + p[1] * HEAD, p[2] * HEAD)


def linear(hex_value):
    def channel(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return tuple(channel(int(hex_value[i:i + 2], 16) / 255) for i in (1, 3, 5))


def ring_points(n, hw, hd, power):
    """Closed ring round the y axis. n == 4 is an exact rectangle; otherwise a
    superellipse (power 2 = ellipse, larger = boxier), starting half a step off the
    x axis so the ring is mirror-symmetric in x and z."""
    if n == 4:
        return [(hw, hd), (-hw, hd), (-hw, -hd), (hw, -hd)]
    points = []
    for k in range(n):
        a = 2 * math.pi * (k + 0.5) / n
        c, s = math.cos(a), math.sin(a)
        points.append((hw * math.copysign(abs(c) ** (2 / power), c), hd * math.copysign(abs(s) ** (2 / power), s)))
    return points


def rotate_x(angle):
    c, s = math.cos(angle), math.sin(angle)
    return lambda p: (p[0], c * p[1] - s * p[2], s * p[1] + c * p[2])


def rotate_z(angle):
    c, s = math.cos(angle), math.sin(angle)
    return lambda p: (c * p[0] - s * p[1], s * p[0] + c * p[1], p[2])


def chain(*steps):
    def apply(p):
        for step in steps:
            p = step(p)
        return p
    return apply


def move(dx, dy, dz):
    return lambda p: (p[0] + dx, p[1] + dy, p[2] + dz)


class Part:
    """One exported mesh built from convex lofts."""

    def __init__(self, name, slotted):
        self.name, self.slotted = name, slotted
        self.verts, self.slots, self.faces, self.colours, self.smooth = [], [], [], [], []

    def loft(self, rings, tint, slot=FIXED, n=8, power=2.4, bottom=True, top=True, smooth=True, shade=1.0, transform=None):
        """`rings` are (y, half width, half depth[, centre x, centre z]) from bottom to top.
        `tint` is a hex colour (crew, fixed crowd colours) or None for a crowd slot, whose
        grey vertex colour is the slot's shade."""
        start = len(self.verts)
        for ring in rings:
            y, hw, hd = ring[:3]
            cx, cz = (ring[3], ring[4]) if len(ring) > 3 else (0.0, 0.0)
            for x, z in ring_points(n, hw, hd, power):
                p = (cx + x, y, cz + z)
                self.verts.append(transform(p) if transform else p)
                self.slots.append(slot)
        rgb = (shade, shade, shade) if tint is None else tuple(c * shade for c in linear(tint))
        loops = [list(range(start + i * n, start + (i + 1) * n)) for i in range(len(rings))]
        faces = []
        for lower, upper in zip(loops, loops[1:]):
            for k in range(n):
                faces.append([lower[k], lower[(k + 1) % n], upper[(k + 1) % n], upper[k]])
        if bottom:
            faces.append(list(loops[0]))
        if top:
            faces.append(list(loops[-1]))
        centre = [sum(self.verts[i][c] for i in range(start, len(self.verts))) / (len(self.verts) - start) for c in range(3)]
        for face in faces:
            self.faces.append(self._outward(face, centre))
            self.colours.append(rgb)
            # Caps stay flat; sides shade smoothly except where sv sets sharp edges.
            self.smooth.append(smooth and len(face) == 4)
        return self

    def box(self, centre, size, tint, slot=FIXED, bottom=True, top=True, shade=1.0, transform=None):
        x, y, z = centre
        w, h, d = size
        return self.loft([(y - h / 2, w / 2, d / 2, x, z), (y + h / 2, w / 2, d / 2, x, z)], tint, slot, n=4,
                         bottom=bottom, top=top, smooth=False, shade=shade, transform=transform)

    def _outward(self, face, centre):
        pts = [self.verts[i] for i in face]
        normal = [0.0, 0.0, 0.0]
        for i, a in enumerate(pts):
            b = pts[(i + 1) % len(pts)]
            normal[0] += (a[1] - b[1]) * (a[2] + b[2])
            normal[1] += (a[2] - b[2]) * (a[0] + b[0])
            normal[2] += (a[0] - b[0]) * (a[1] + b[1])
        middle = [sum(p[c] for p in pts) / len(pts) for c in range(3)]
        out = sum(normal[c] * (middle[c] - centre[c]) for c in range(3))
        return face if out >= 0 else list(reversed(face))

    def build(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata([sv.to_blender(v) for v in self.verts], [], self.faces)
        mesh.polygons.foreach_set("use_smooth", self.smooth)
        mesh.set_sharp_from_angle(angle=math.radians(65))
        colour = mesh.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
        values = []
        for polygon, rgb in zip(mesh.polygons, self.colours):
            values.extend([*rgb, 1.0] * polygon.loop_total)
        colour.data.foreach_set("color", values)
        mesh.color_attributes.active_color = colour
        if self.slotted:
            slot = mesh.attributes.new("_SLOT", "FLOAT", "POINT")
            slot.data.foreach_set("value", [float(s) for s in self.slots])
        mesh.validate()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        return obj


# --- Shared body (rig frames) -------------------------------------------------------------
# Each helper takes a tint per piece: a hex colour for crew, None (slot) for fans.

def body_torso(part, shirt, trousers, accent, slots=None):
    s = slots or {}
    # Hips in trouser colour, hidden under the chest when standing, visible between the thighs.
    part.loft([(-0.07, 0.17, 0.105), (0.05, 0.185, 0.115)], trousers, s.get("trousers", FIXED), n=6,
              bottom=False, top=False)
    # Chest: waist, ribs, shoulders and a sloped top up to the neck (0.49 m).
    part.loft([(0.0, 0.178, 0.112), (0.25, 0.205, 0.124), (0.415, 0.222, 0.124), (0.49, 0.135, 0.094)],
              shirt, s.get("shirt", FIXED), power=2.8, bottom=False)
    # Kit trim: a yoke from the shoulders up round the neck, where the code model had its chest band.
    part.loft([(0.44, 0.196, 0.121, 0, 0.002), (0.505, 0.1, 0.08, 0, 0.004)], accent, s.get("accent", FIXED),
              power=2.8, bottom=False, top=False)


def body_head(part, skin, hair, offset=0.0, slots=None, hair_shape="short"):
    s = slots or {}
    lift = move(0, offset, 0)
    part.loft([(-0.03, 0.058, 0.052, 0, 0.005), (0.07, 0.055, 0.05, 0, 0.008)], skin, s.get("skin", FIXED), n=6,
              bottom=False, top=False, transform=lift)
    big = head_space(offset)
    # Skull: chin, cheeks and crown, drawn in the old 0.27 x 0.29 x 0.25 head box and scaled by HEAD.
    part.loft([(0.045, 0.088, 0.084, 0, 0.026), (0.155, 0.13, 0.122, 0, 0.014), (0.27, 0.133, 0.124, 0, 0.002),
               (0.335, 0.1, 0.095, 0, -0.005)], skin, s.get("skin", FIXED), power=2.3, top=hair_shape == "none",
              transform=big)
    # Face: two dark eyes and nothing else, like the bear's ink eyes.
    for side in (-1, 1):
        part.loft([(0.178, 0.013, 0.008, side * 0.046, 0.127), (0.216, 0.013, 0.008, side * 0.046, 0.124)],
                  INK, FIXED, n=4, bottom=False, top=False, smooth=False, transform=big)
    if hair_shape == "short":
        # Hair cap over the crown and down the back of the head; hats sit above 0.31 m.
        part.loft([(0.16, 0.137, 0.098, 0, -0.047), (0.28, 0.142, 0.133, 0, -0.01), (0.345, 0.122, 0.114, 0, -0.012),
                   (0.376, 0.07, 0.066, 0, -0.012)], hair, s.get("hair", FIXED), bottom=False, transform=big)


def body_arm(part, sleeve, skin, slots=None):
    s = slots or {}
    part.loft([(-0.38, 0.05, 0.056), (0.0, 0.064, 0.072), (0.035, 0.05, 0.056)],
              sleeve, s.get("sleeve", FIXED), n=6, bottom=False)
    part.loft([(-0.37, 0.046, 0.052, 0, 0.005), (-0.492, 0.04, 0.047, 0, 0.011)],
              skin, s.get("skin", FIXED), n=6, top=False)


def body_thigh(part, trousers, slots=None):
    s = slots or {}
    # Down to a rounded knee below the joint so a bent knee has no notch.
    part.loft([(-0.392, 0.055, 0.06), (-0.34, 0.077, 0.09), (0.03, 0.084, 0.098)],
              trousers, s.get("trousers", FIXED), n=6, top=False)


def body_shin(part, trousers, shoes, slots=None):
    s = slots or {}
    part.loft([(-0.29, 0.056, 0.064, 0, -0.005), (0.03, 0.074, 0.084)], trousers, s.get("trousers", FIXED), n=6,
              bottom=False, top=False)
    # Shoe: long sole with a rounded toe, narrowing to the ankle.
    part.loft([(-0.405, 0.088, 0.152, 0, 0.036), (-0.355, 0.092, 0.15, 0, 0.04), (-0.285, 0.064, 0.085, 0, -0.008)],
              shoes, s.get("shoes", FIXED), n=6, power=2.2, top=False)


FAN = {"shirt": SLOT["shirt"], "accent": SLOT["accent"], "sleeve": SLOT["sleeve"], "trousers": SLOT["trousers"],
       "shoes": SLOT["shoes"], "skin": SLOT["skin"], "hair": SLOT["hair"]}
objects = []


def emit(part):
    objects.append(part.build())


# --- Nearby fans: crowdRigParts.ts RIG_PARTS ------------------------------------------------
p = Part("crowd_torso", True); body_torso(p, None, None, None, FAN); emit(p)
p = Part("crowd_head", True); body_head(p, None, None, slots=FAN); emit(p)
p = Part("crowd_arm", True); body_arm(p, None, None, FAN); emit(p)
p = Part("crowd_thigh", True); body_thigh(p, None, FAN); emit(p)
p = Part("crowd_shin", True); body_shin(p, None, None, FAN); emit(p)

p = Part("crowd_puffer", True)
# Quilted shell: two inset rings crease the two seams without extra pieces.
# The shell rises into a stand-up collar round the neck.
p.loft([(-0.01, 0.238, 0.182), (0.155, 0.226, 0.172), (0.365, 0.232, 0.176), (0.5, 0.17, 0.146), (0.56, 0.152, 0.13)],
       None, SLOT["shirt"], bottom=False, top=False)
p.box((0, 0.25, 0.186), (0.08, 0.44, 0.012), None, SLOT["accent"], bottom=False, top=False)
emit(p)

p = Part("crowd_hood", True)
p.loft([(0.42, 0.13, 0.055, 0, -0.165), (0.59, 0.142, 0.072, 0, -0.19), (0.65, 0.09, 0.048, 0, -0.185)],
       None, SLOT["shirt"], shade=0.9)
emit(p)

p = Part("crowd_coat", True)
p.loft([(0.45, 0.172, 0.15), (0.56, 0.16, 0.138)], None, SLOT["shirt"], bottom=False, top=False, shade=0.82)
emit(p)

p = Part("crowd_coatLap", True)
p.box((0, -0.17, 0.125), (0.45, 0.37, 0.045), None, SLOT["shirt"], shade=0.92)
emit(p)

p = Part("crowd_suit", True)
p.box((0, 0.483, 0.07), (0.2, 0.06, 0.14), "#f3f1ec", FIXED, bottom=False)
p.loft([(0.2, 0.03, 0.006, 0, 0.13), (0.45, 0.019, 0.006, 0, 0.127)], None, SLOT["club"], n=4, smooth=False)
emit(p)

p = Part("crowd_scarf", True)
p.loft([(0.455, 0.176, 0.15), (0.54, 0.166, 0.14)], None, SLOT["scarf"], bottom=False, top=False)
p.box((0.09, 0.32, 0.14), (0.09, 0.3, 0.03), None, SLOT["scarf"], top=False)
p.box((0.09, 0.24, 0.156), (0.093, 0.05, 0.01), None, SLOT["scarfAccent"], top=False, bottom=False)
emit(p)

p = Part("crowd_beanie", True)
p.loft([(0.315, 0.152, 0.142), (0.42, 0.138, 0.128), (0.448, 0.088, 0.082)], None, SLOT["hat"], bottom=False, transform=head_space())
p.loft([(0.305, 0.158, 0.148), (0.355, 0.157, 0.147)], None, SLOT["hatAccent"], bottom=False, top=False, transform=head_space())
emit(p)

p = Part("crowd_cap", True)
p.loft([(0.33, 0.148, 0.138), (0.4, 0.112, 0.104)], None, SLOT["hat"], bottom=False, transform=head_space())
p.box((0, 0.339, 0.17), (0.22, 0.022, 0.12), None, SLOT["hat"], shade=0.8, transform=head_space())
emit(p)

p = Part("crowd_flatCap", True)
p.loft([(0.33, 0.152, 0.158, 0, 0.02), (0.39, 0.128, 0.128, 0, 0.005)], None, SLOT["hat"], bottom=False, transform=head_space())
emit(p)

p = Part("crowd_bucket", True)
p.loft([(0.33, 0.172, 0.167), (0.42, 0.138, 0.134)], None, SLOT["hat"], bottom=False, transform=head_space())
p.loft([(0.33, 0.175, 0.17), (0.358, 0.172, 0.168)], None, SLOT["hatAccent"], bottom=False, top=False, transform=head_space())
emit(p)

p = Part("crowd_phone", True)
p.box((0, -0.5, 0.07), (0.075, 0.15, 0.02), "#17191d")
emit(p)

p = Part("crowd_cup", True)
p.loft([(-0.535, 0.036, 0.036, 0, 0.08), (-0.395, 0.044, 0.044, 0, 0.08)], "#f2efe6", FIXED, n=4, top=False)
emit(p)

p = Part("crowd_heldScarf", True)
p.box((0, 1.08, 0.12), (0.98, 0.12, 0.05), None, SLOT["scarf"])
p.box((0, 1.08, 0.148), (0.22, 0.125, 0.01), None, SLOT["scarfAccent"], top=False, bottom=False)
emit(p)

p = Part("crowd_pennant", True)
p.box((0, -0.85, 0), (0.03, 0.95, 0.03), "#ddd3bc")
p.box((0, -1.15, 0.14), (0.02, 0.3, 0.24), None, SLOT["club"])
p.box((0, -1.15, 0.38), (0.02, 0.3, 0.24), None, SLOT["scarfAccent"])
emit(p)

# --- Distant fans: seated from the tread, like createFanGeometry(true, ..., distant) --------

def far_fan(part):
    # Lap and shins as one block, front edge leaning out to the feet.
    part.loft([(0.055, 0.17, 0.15, 0, 0.255), (0.525, 0.18, 0.215, 0, 0.17)], None, SLOT["trousers"], n=4,
              bottom=False, smooth=False)
    # Torso with sloped shoulders.
    part.loft([(0.5, 0.2, 0.115), (0.91, 0.215, 0.125), (0.995, 0.14, 0.1)], None, SLOT["shirt"], n=4,
              bottom=False, smooth=False)
    # Wider than the code head, like the big near heads; the top stays under the far hat (1.32 m).
    part.loft([(1.0, 0.165, 0.145, 0, 0.015), (1.33, 0.15, 0.132, 0, 0.005)], None, SLOT["skin"], n=4,
              bottom=False, smooth=False)


def far_arms(part):
    for side in (-1, 1):
        part.loft([(0.79, 0.06, 0.07, side * 0.29, 0.09), (1.31, 0.055, 0.065, side * 0.29, 0.09)],
                  None, SLOT["sleeve"], n=4, bottom=False, smooth=False)


p = Part("fan_far_rest", True); far_fan(p); emit(p)
p = Part("fan_far_cheer_scarf", True); far_fan(p); far_arms(p)
p.box((0, 1.4, 0.1), (0.83, 0.11, 0.08), None, SLOT["accent"])
emit(p)
p = Part("fan_far_cheer_flag", True); far_fan(p); far_arms(p)
p.box((0.29, 1.41, 0.1), (0.035, 0.72, 0.035), "#ddd3bc", bottom=False)
p.box((0.47, 1.64, 0.1), (0.35, 0.24, 0.035), None, SLOT["club"])
p.box((0.47, 1.64, 0.122), (0.1, 0.13, 0.015), None, SLOT["accent"], top=False, bottom=False)
emit(p)

# --- Crew: crewGeometry.ts LOOK (torso includes the head, 0.49 m above the hips) ------------
SKIN, HAIR, TROUSERS, SHOE = "#d4a17d", "#443c38", "#252c36", "#171a1f"
NECK = 0.49


def crew_torso(name, jacket, collar, extras, hair=True):
    part = Part(name, False)
    body_torso(part, jacket, TROUSERS, collar)
    body_head(part, SKIN, HAIR, offset=NECK, hair_shape="short" if hair else "none")
    extras(part)
    return part


crew_head = head_space(NECK)


def steward(part):
    # Hi-vis tabard over the jacket with two reflective bands.
    part.loft([(0.04, 0.188, 0.122), (0.25, 0.214, 0.134), (0.43, 0.212, 0.132)], "#d3df3b", bottom=False, top=False,
              power=2.8)
    for y in (0.13, 0.31):
        w = 0.2 + 0.014 * (y - 0.04) / 0.21
        part.loft([(y - 0.018, w, 0.131), (y + 0.018, w + 0.001, 0.132)], "#e8ebe4", bottom=False, top=False,
                  power=2.8)


def photographer(part):
    part.loft([(0.04, 0.186, 0.12), (0.25, 0.212, 0.132), (0.42, 0.208, 0.13)], "#e5822e", bottom=False, top=False,
              power=2.8)
    part.box((0, 0.29, 0.137), (0.15, 0.11, 0.01), "#f3eee3", top=False, bottom=False)
    part.loft([(0.3, 0.148, 0.138), (0.39, 0.11, 0.104)], "#1c2026", bottom=False, transform=crew_head)
    part.loft([(0.3, 0.11, 0.065, 0, 0.17), (0.32, 0.106, 0.06, 0, 0.17)], "#1c2026", power=3.0,
              smooth=False, transform=crew_head)


def camera_op(part):
    # Headset band over the crown and two ear cups.
    part.box((0, 0.37, 0), (0.31, 0.03, 0.06), "#15181c", bottom=False, transform=crew_head)
    for side in (-1, 1):
        part.loft([(0.155, 0.022, 0.05, side * 0.142, 0), (0.255, 0.022, 0.05, side * 0.142, 0)],
                  "#15181c", n=6, power=2.0, transform=crew_head)


def ballkid(part):
    for side in (-1, 1):
        # White stripe following the tapered side of the tracksuit.
        part.loft([(0.02, 0.006, 0.026, side * 0.18, 0), (0.25, 0.006, 0.026, side * 0.206, 0),
                   (0.42, 0.006, 0.026, side * 0.213, 0)], "#e8ecef", n=4, bottom=False, top=False, smooth=False)
    part.loft([(0.45, 0.124, 0.098, 0, 0.004), (0.51, 0.104, 0.082, 0, 0.004)], "#e8ecef", bottom=False, top=False)


def vendor(part):
    part.loft([(-0.03, 0.19, 0.01, 0, 0.118), (0.39, 0.175, 0.01, 0, 0.132)], "#b6463b", n=4, smooth=False)
    part.loft([(0.305, 0.142, 0.13), (0.405, 0.135, 0.122)], "#f4f1e8", n=8, power=3.0, bottom=False,
              smooth=False, transform=crew_head)
    part.loft([(0.31, 0.145, 0.133), (0.34, 0.144, 0.132)], "#b6463b", n=8, power=3.0, bottom=False,
              top=False, smooth=False, transform=crew_head)


CREW = {
    "steward": ("#27313f", "#27313f", "#27313f", steward, True),
    "photographer": ("#3b4048", "#3b4048", "#3b4048", photographer, True),
    "camera": ("#22262c", "#22262c", "#22262c", camera_op, True),
    "ballkid": ("#2f4766", "#2f4766", "#2f4766", ballkid, True),
    # The paper cap covers the hair.
    "vendor": ("#ece5d6", "#ece5d6", "#ece5d6", vendor, False),
}
for role, (jacket, collar, sleeve, extras, hair) in CREW.items():
    emit(crew_torso(f"crew_torso_{role}", jacket, collar, extras, hair))
    p = Part(f"crew_arm_{role}", False); body_arm(p, sleeve, SKIN); emit(p)
p = Part("crew_thigh", False); body_thigh(p, TROUSERS); emit(p)
p = Part("crew_shin", False); body_shin(p, TROUSERS, SHOE); emit(p)

# Props, in the frame each follows.
along_z = rotate_x(math.pi / 2)   # loft axis y -> z


def tube_z(part, centre, radius, length, tint, n=8, top=True, bottom=True):
    x, y, z = centre
    part.loft([(-length / 2, radius, radius), (length / 2, radius, radius)], tint, n=n, power=2.0, top=top,
              bottom=bottom, transform=chain(along_z, move(x, y, z)))


p = Part("crew_prop_camera", False)
p.box((0, 0.63, 0.4), (0.17, 0.13, 0.11), "#17191c")
tube_z(p, (0, 0.62, 0.6), 0.05, 0.32, "#e6e2d8")
tube_z(p, (0, 0.62, 0.78), 0.062, 0.05, "#2b2f35")
emit(p)

p = Part("crew_prop_tripod", False)
for (rx, rz, x, z) in ((-0.2, 0.0, 0.0, -0.1), (0.12, 0.18, -0.1, 0.06), (0.12, -0.18, 0.1, 0.06)):
    p.loft([(-0.59, 0.018, 0.018), (0.59, 0.016, 0.016)], "#2a2d31", n=4, bottom=False, top=False, smooth=False,
           transform=chain(rotate_x(rx), rotate_z(rz), move(x, 0.58, z)))
p.box((0, 1.18, 0), (0.14, 0.08, 0.14), "#2a2d31", bottom=False)
p.loft([(1.21, 0.13, 0.24, 0, 0.02), (1.45, 0.12, 0.22, 0, 0.02)], "#1b1e22", n=8, power=4.0, smooth=False)
tube_z(p, (0, 1.33, 0.33), 0.075, 0.18, "#2d3238", bottom=False)
p.box((-0.17, 1.38, -0.15), (0.08, 0.09, 0.12), "#1b1e22")
p.box((0, 1.47, 0.02), (0.05, 0.04, 0.3), "#b6463b", bottom=False)
emit(p)

p = Part("crew_prop_ball", False)
rings = [(0.1 - 0.11 * math.cos(math.pi * k / 6), 0.11 * math.sin(math.pi * k / 6), 0.11 * math.sin(math.pi * k / 6),
          0.32, 0.06) for k in range(1, 6)]
p.loft(rings, "#f1f1ec", n=8, power=2.0)
# Two dark panels, like a match ball's print.
p.box((0.32, 0.1, 0.171), (0.06, 0.06, 0.004), "#2c3036", top=False, bottom=False)
p.box((0.32, 0.1, -0.051), (0.06, 0.06, 0.004), "#2c3036", top=False, bottom=False)
emit(p)

p = Part("crew_prop_tray", False)
p.box((0, 0.2, 0.36), (0.5, 0.035, 0.32), "#7a5434")
p.box((0, 0.225, 0.36), (0.48, 0.015, 0.3), "#8c6440", bottom=False)
for i, x in enumerate((-0.17, 0.0, 0.17)):
    for z in (0.28, 0.43):
        if (i + (1 if z > 0.3 else 0)) % 3 == 0:
            p.loft([(0.218, 0.055, 0.055, x, z), (0.25, 0.05, 0.05, x, z)], "#d9a75c", n=8, power=2.0, bottom=False)
        else:
            p.loft([(0.218, 0.033, 0.033, x, z), (0.32, 0.039, 0.039, x, z)], "#f3efe4", n=6, power=2.0,
                   bottom=False, top=False)
            p.loft([(0.32, 0.041, 0.041, x, z), (0.333, 0.039, 0.039, x, z)], "#b6463b", n=6, power=2.0, bottom=False)
emit(p)

sv.export_glb(args.out, objects, attributes=True)
sv.write_report(args.report, objects)
