"""Renders the layout reference from above, to check that what Blender sees matches the game.

  blender --background --factory-startup --python assets/blender/tools/layout_preview.py -- \
      --layout .cache/layout/anfield.json --out .cache/layout/anfield.png [--blend .cache/layout/anfield.blend]

With --blend it also saves a .blend that opens with the reference collection ready to model on.
"""
import argparse
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import sv_assets as sv  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
parser = argparse.ArgumentParser()
parser.add_argument("--layout", required=True)
parser.add_argument("--out", required=True)
parser.add_argument("--blend")
args = parser.parse_args(argv)

sv.reset()
data, objects = sv.load_layout(args.layout)

# Frame every reference object with a top-down orthographic camera (north = -Z in game space).
points = [obj.matrix_world @ Vector(corner) for obj in objects for corner in obj.bound_box]
low = Vector((min(p.x for p in points), min(p.y for p in points), min(p.z for p in points)))
high = Vector((max(p.x for p in points), max(p.y for p in points), max(p.z for p in points)))
centre = (low + high) / 2
camera_data = bpy.data.cameras.new("REF_camera")
camera_data.type = "ORTHO"
camera_data.ortho_scale = max(high.x - low.x, high.y - low.y) * 1.05
camera = bpy.data.objects.new("REF_camera", camera_data)
camera.location = (centre.x, centre.y, high.z + 50)
bpy.context.scene.collection.objects.link(camera)
scene = bpy.context.scene
scene.camera = camera
camera_data.clip_end = high.z - low.z + 100

scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.light = "STUDIO"
scene.display.shading.color_type = "OBJECT"
scene.display.shading.show_cavity = True
scene.render.resolution_x = 1400
scene.render.resolution_y = int(1400 * (high.y - low.y) / max(high.x - low.x, 1e-6))
scene.render.filepath = args.out
bpy.ops.render.render(write_still=True)
if args.blend:
    bpy.ops.wm.save_as_mainfile(filepath=args.blend)
print(f"LAYOUT PREVIEW {data['stadium']}: {len(objects)} reference objects -> {args.out}")
