"""Stadium tip-up chair for the bowl seats (InstancedMesh in ClubStadium.tsx).

Datum: the seat point from shared/terraces.ts (centre of the seat surface, 0.48 m above
the tread). The chair faces +Z. It must stay inside CHAIR (|x| <= 0.31, |z| <= 0.23) and
reach the tread at y = -0.48; client/src/world/stadiums/seatModel.test.ts checks this.
White parts take the stand's instance colour; the pedestal stays dark.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import sv_assets as sv  # noqa: E402

args = sv.options()
sv.reset()

HALF = 0.29          # half width of shell (CHAIR.halfWidth is 0.31)
FLOOR = -0.48        # tread under the chair (CHAIR.seatHeight below the datum)
BACK_TILT = 0.07     # backrest top leans this far back over its 0.49 m height

down = lambda n: n[1] < -0.9          # undersides face the tread
behind = lambda n: n[2] < -0.9        # pan's back edge sits inside the backrest
caps = lambda n: abs(n[1]) > 0.9      # pedestal top/bottom are covered


def pan_shade(normal, centre):
    return 1.0 if normal[1] > 0.5 else 0.82


def back_shade(normal, centre):
    if normal[2] > 0.3:   # front: darker near the seat, like contact shadow
        return 0.74 + 0.26 * min(1.0, max(0.0, centre[1] / 0.42))
    return 0.66 if normal[2] < -0.3 else 0.86


chair = sv.Solid("prop_seat")

# Seat pan: flat top 0.02 m above the datum with a chamfered front lip.
chair.hull([(x, y, z) for x in (-HALF, HALF) for (y, z) in
            ((0.02, -0.13), (0.02, 0.17), (0.0, 0.21), (-0.045, 0.21), (-0.045, -0.13))],
           pan_shade, drop=lambda n: down(n) or behind(n))

# Backrest: reclined shell with clipped top corners, overlapping the pan to hide the seam.
def back_z(y, depth):
    return -0.12 - BACK_TILT * (y - 0.01) / 0.49 - depth

profile = ((-HALF, 0.01), (HALF, 0.01), (HALF, 0.44), (HALF - 0.05, 0.5), (-HALF + 0.05, 0.5), (-HALF, 0.44))
chair.hull([(x, y, back_z(y, depth)) for depth in (0.0, 0.04) for (x, y) in profile],
           back_shade, drop=down)

# Pedestal from the tread to the pan underside, set back so it reads behind the legs.
chair.hull([(x, y, z) for x in (-0.035, 0.035) for z in (-0.085, -0.015) for y in (FLOOR, -0.04)],
           lambda normal, centre: 0.12, drop=caps)

obj = chair.build()
sv.export_glb(args.out, [obj])
sv.write_report(args.report, [obj])
