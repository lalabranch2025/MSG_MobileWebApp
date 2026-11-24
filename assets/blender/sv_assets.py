"""Shared helpers for SportVerse asset scripts. Run headless by scripts/build-assets.mjs.

Coordinate rules (docs/ASSET-PIPELINE.md):
- Metres. Scripts describe shapes in three.js coordinates (x right, y up, z towards the
  viewer) because the game's layout data uses them. `to_blender` converts to Blender's
  Z-up frame, and the glTF exporter converts back, so a point keeps its game position.
- A prop faces three.js +Z (Blender -Y). Its origin is the asset's datum, e.g. a chair's
  seat point from shared/terraces.ts.
- Vertex colours are linear multipliers. White keeps the runtime colour (for example a
  club's instance colour on chairs); darker values add shading without extra draw calls.
"""
import argparse
import json
import math
import sys

import bmesh
import bpy


def options():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True, help="raw GLB path")
    parser.add_argument("--report", required=True, help="JSON report path")
    parser.add_argument("--layout", help="layout reference JSON from scripts/export-layout.mjs")
    return parser.parse_args(argv)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def to_blender(point):
    x, y, z = point
    return (x, -z, y)


def to_three(point):
    x, y, z = point
    return (x, z, -y)


class Solid:
    """Builds one mesh from convex parts, each with its own shading rule."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()

    def hull(self, points, shade, drop=lambda normal: False):
        """Adds the convex hull of three.js points. `shade(normal, centre)` returns a linear
        multiplier per face; `drop(normal)` removes faces that are never visible."""
        bm = self.bm
        before = set(bm.faces)
        verts = [bm.verts.new(to_blender(p)) for p in points]
        result = bmesh.ops.convex_hull(bm, input=verts)
        unused = [v for v in result["geom_interior"] + result["geom_unused"] if isinstance(v, bmesh.types.BMVert)]
        if unused:
            bmesh.ops.delete(bm, geom=unused, context="VERTS")
        part = [f for f in bm.faces if f not in before]
        # Merge coplanar hull triangles so each flat side is one polygon.
        bmesh.ops.dissolve_limit(bm, angle_limit=0.001, verts=list({v for f in part for v in f.verts}),
                                 edges=list({e for f in part for e in f.edges}))
        bm.normal_update()
        part = [f for f in bm.faces if f not in before]
        hidden = [f for f in part if drop(to_three(f.normal))]
        if hidden:
            bmesh.ops.delete(bm, geom=hidden, context="FACES_ONLY")
        for face in part:
            if face.is_valid:
                face.smooth = False
                self._shade(face, shade(to_three(face.normal), to_three(face.calc_center_median())))

    def _shade(self, face, value):
        layer = self.bm.loops.layers.float_color.get("Col") or self.bm.loops.layers.float_color.new("Col")
        for loop in face.loops:
            loop[layer] = (value, value, value, 1.0)

    def build(self):
        mesh = bpy.data.meshes.new(self.name)
        canonical = canonical_copy(self.bm)
        self.bm.free()
        canonical.to_mesh(mesh)
        canonical.free()
        mesh.color_attributes.active_color = mesh.color_attributes["Col"]
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        return obj


def canonical_copy(source):
    """Copy of `source` with faces in coordinate order, each starting at its smallest corner
    (winding kept). bmesh operators such as convex_hull do not always return faces in the
    same order, which made rebuilt GLBs differ now and then."""
    def key(co):
        return tuple(round(c, 6) for c in co)
    colour = source.loops.layers.float_color.get("Col")
    faces = []
    for face in source.faces:
        loops = list(face.loops)
        start = min(range(len(loops)), key=lambda i: key(loops[i].vert.co))
        loops = loops[start:] + loops[:start]
        faces.append((tuple(key(loop.vert.co) for loop in loops),
                      [(tuple(loop.vert.co), tuple(loop[colour]) if colour else None) for loop in loops], face.smooth))
    faces.sort(key=lambda item: item[0])
    out = bmesh.new()
    layer = out.loops.layers.float_color.new("Col") if colour else None
    verts = {}
    for _, corners, smooth in faces:
        made = []
        for co, _ in corners:
            vert = verts.get(key(co))
            if vert is None:
                vert = verts[key(co)] = out.verts.new(co)
            made.append(vert)
        new_face = out.faces.new(made)
        new_face.smooth = smooth
        if layer:
            for loop, (_, rgba) in zip(new_face.loops, corners):
                loop[layer] = rgba
    return out


def export_glb(path, objects, attributes=False):
    """Writes only `objects` (reference layout objects stay in the .blend only). With
    `attributes`, custom point attributes whose names start with "_" are exported too."""
    for obj in bpy.context.scene.objects:
        obj.select_set(obj in objects)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
        export_materials="NONE", export_vertex_color="NAME", export_vertex_color_name="Col",
        export_texcoords=False, export_normals=True, export_tangents=False, export_extras=False,
        export_cameras=False, export_lights=False, export_animations=False, export_skins=False, export_morph=False,
        export_attributes=attributes)


def write_report(path, objects):
    """Triangle counts and three.js-space bounds, checked again after compression."""
    meshes = []
    for obj in objects:
        mesh = obj.data
        mesh.calc_loop_triangles()
        points = [to_three(obj.matrix_world @ v.co) for v in mesh.vertices]
        meshes.append({
            "name": obj.name,
            "triangles": len(mesh.loop_triangles),
            "min": [round(min(p[i] for p in points), 4) for i in range(3)],
            "max": [round(max(p[i] for p in points), 4) for i in range(3)],
        })
    with open(path, "w", encoding="utf-8") as handle:
        json.dump({"blender": bpy.app.version_string, "meshes": meshes}, handle, indent=2)


REF_COLOURS = {"field": (0.20, 0.45, 0.25), "terrace": (0.55, 0.18, 0.20), "seat": (0.85, 0.85, 0.85),
               "solid": (0.45, 0.50, 0.60), "floor": (0.32, 0.34, 0.38), "board": (0.15, 0.20, 0.35)}


def load_layout(path):
    """Builds the shared layout (scripts/export-layout.mjs) as reference objects in a
    `REF_layout` collection, so new models can be shaped against the walkable space.
    Reference objects are never exported: export_glb writes only the objects it is given."""
    with open(path, encoding="utf-8") as handle:
        data = json.load(handle)
    layout = data["layout"]
    collection = bpy.data.collections.new("REF_layout")
    bpy.context.scene.collection.children.link(collection)
    made = []

    def link(name, bm, colour):
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(name, mesh)
        obj.color = (*colour, 1.0)
        collection.objects.link(obj)
        made.append(obj)
        return obj

    def hull(name, points, colour):
        bm = bmesh.new()
        bmesh.ops.convex_hull(bm, input=[bm.verts.new(to_blender(p)) for p in points])
        return link(name, bm, colour)

    def box(name, x, z, width, depth, y0, y1, colour):
        return hull(name, [(x + sx * width / 2, y, z + sz * depth / 2)
                           for sx in (-1, 1) for sz in (-1, 1) for y in (y0, y1)], colour)

    field = layout.get("field")
    if field:
        box("REF_field", field["centerX"], field["centerZ"], field["width"], field["length"], -0.05, 0.0,
            REF_COLOURS["field"])
    for wedge in data.get("terraceWedges", []):
        (f0, f1), (b0, b1) = wedge["front"], wedge["back"]
        low, top = wedge["floorY"], wedge["topY"]
        hull("REF_terrace_" + wedge["id"], [(f0[0], low, f0[1]), (f1[0], low, f1[1]), (b0[0], low, b0[1]),
                                             (b1[0], low, b1[1]), (b0[0], top, b0[1]), (b1[0], top, b1[1])],
             REF_COLOURS["terrace"])

    # Seats as one mesh of 0.5 x 0.4 m tiles at seat height, so rows and aisles read at a glance.
    bm = bmesh.new()
    for seat in layout.get("seats", []):
        c, s = math.cos(seat["yaw"]), math.sin(seat["yaw"])
        corners = [(-0.25, -0.2), (0.25, -0.2), (0.25, 0.2), (-0.25, 0.2)]
        verts = [bm.verts.new(to_blender((seat["x"] + c * u + s * d, seat["y"] + 0.02, seat["z"] - s * u + c * d)))
                 for u, d in corners]
        bm.faces.new(verts)
    link("REF_seats", bm, REF_COLOURS["seat"])

    tunnel = layout["tunnel"]
    box("REF_tunnel", tunnel["x"], (tunnel["frontZ"] + tunnel["backZ"]) / 2, tunnel["width"],
        tunnel["backZ"] - tunnel["frontZ"], 0.0, tunnel.get("ceiling", 3.0), REF_COLOURS["solid"])
    board = layout.get("board")
    if board and "centerY" in board:
        half = board["height"] / 2
        box("REF_board", board["x"], board["z"], board["width"], board.get("depth", 1.0),
            board["centerY"] - half, board["centerY"] + half, REF_COLOURS["board"])

    # Any other list of footprints (city buildings, rails, gate posts, entrance blocks...).
    def footprints(prefix, items):
        for index, item in enumerate(items):
            if isinstance(item, dict) and {"x", "z", "width", "depth"} <= item.keys():
                box(f"REF_{prefix}_{item.get('id', index)}", item["x"], item["z"], item["width"], item["depth"],
                    0.0, item.get("height", 1.0), REF_COLOURS["solid"])

    for key, value in layout.items():
        if isinstance(value, list) and key not in ("seats", "terraces", "goals"):
            footprints(key, value)
    district = layout.get("cityDistrict")
    if district:
        for key in ("square", "approach"):
            part = district[key]
            box("REF_" + key, part["x"], part["z"], part["width"], part["depth"], -0.05, 0.0, REF_COLOURS["floor"])
        footprints("district", district.get("buildings", []) + district.get("barriers", []))
    return data, made
