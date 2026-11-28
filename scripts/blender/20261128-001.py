"""「ふわとろオムライス」（channels/cooking 20261128-001）の舞台。Blender 版（three.js 版 channels/cooking/scenes/20261128-001.js と見比べる。D-036）。

    python scripts/render_3d.py -c cooking 20261128-001 --stills 1,7,12.5,22.5,26.6,31.5

three.js 版と同じ段取り・同じ置き場所・同じ座標（Y が上、1 = 約 10cm）で作る。すべての物をルートの空（X 軸で +90°）の子にして、
three.js の (x, y, z) がそのまま使えるようにした。動きは three.js と同じく「時刻 t の姿」を毎コマ計算する（frame_change_pre）。
具・米粒（4,000 個ほど）は1つのメッシュにまとめ、numpy で頂点を動かす。
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kit  # noqa: E402

args = kit.parse_args()
tl = kit.Timeline(args.timing, args.fps)
S = tl.S
import json  # noqa: E402
P = {p["index"]: p for p in json.loads(Path(args.timing).read_text(encoding="utf-8"))["paragraphs"]}
END = tl.duration

scene = kit.setup_scene(args, END, world_color=(0.95, 0.88, 0.80))
scene.render.use_lock_interface = True   # 書き出し中にハンドラでメッシュを変えるため
try:
    scene.view_settings.view_transform = "Khronos PBR Neutral"   # three.js の NeutralToneMapping に合わせる
    scene.view_settings.look = "None"
except TypeError:
    pass
scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.55

ROOT = kit.empty("root", rot=(math.pi / 2, 0, 0))   # three.js の座標（Y が上）→ Blender（Z が上）


# ---- 数と時間（three.js の kit/core.js と同じ） ----------------------------------------
def clamp(x, a=0.0, b=1.0):
    return np.minimum(b, np.maximum(a, x))


def lerp(a, b, k):
    return a + (b - a) * k


def smooth(k):
    k = clamp(k)
    return k * k * (3 - 2 * k)


def ease_out(k):
    return 1 - (1 - clamp(k)) ** 3


def ease_in(k):
    return clamp(k) ** 3


def ease_io(k):
    k = clamp(k)
    return np.where(k < 0.5, 4 * k ** 3, 1 - (-2 * k + 2) ** 3 / 2)


def seg(t, a, b):
    return clamp((t - a) / (b - a))


def back_out(k):
    k = clamp(k)
    c = 1.70158
    return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2


def V(x, y, z):
    return Vector((x, y, z))


def arc(a, b, k, lift=1.5):
    k = float(k)
    return a.lerp(b, k) + V(0, math.sin(math.pi * k) * lift, 0)


# ---- 材質 ----------------------------------------------------------------------
def mat(name, color, rough=0.6, metal=0.0, coat=0.0, alpha=None):
    m = kit.material(name, color, rough=rough)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    if alpha is not None:
        b.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    return m


def hexc(h):
    """#rrggbb（sRGB）→ Blender の色（リニア）"""
    def lin(c):
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin((h >> 16) & 255), lin((h >> 8) & 255), lin(h & 255))


def vcol_mat(name, rough=0.4, coat=0.0, attr="col"):
    """頂点の色（attr）で塗る材質"""
    m = mat(name, (1, 1, 1), rough=rough, coat=coat)
    nt = m.node_tree
    a = nt.nodes.new("ShaderNodeVertexColor")
    a.layer_name = attr
    nt.links.new(a.outputs["Color"], nt.nodes["Principled BSDF"].inputs["Base Color"])
    return m


def tiles(name):
    m = mat(name, (0.9, 0.87, 0.8), rough=0.3)
    nt = m.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord")
    br = nt.nodes.new("ShaderNodeTexBrick")
    br.inputs["Scale"].default_value = 0.6
    br.inputs["Color1"].default_value = (*hexc(0xf4efe6), 1)
    br.inputs["Color2"].default_value = (*hexc(0xf1ebe0), 1)
    br.inputs["Mortar"].default_value = (*hexc(0xd9cfc0), 1)
    nt.links.new(tc.outputs["Object"], br.inputs["Vector"])
    nt.links.new(br.outputs["Color"], nt.nodes["Principled BSDF"].inputs["Base Color"])
    return m


# ---- 形（three.js の基本図形にあたるもの） ------------------------------------------
def link(o, parent=None):
    o.parent = parent or ROOT
    return o


def mesh_obj(name, verts, faces, m, parent=None, smooth_shade=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    if smooth_shade:
        me.shade_smooth()
    o = bpy.data.objects.new(name, me)
    kit.col().objects.link(o)
    if m:
        me.materials.append(m)
    return link(o, parent)


def lathe(name, pts, m, segs=96, parent=None):
    """(r, y) の輪郭を Y 軸のまわりに回した形（three.js の LatheGeometry）"""
    verts, faces = [], []
    n = len(pts)
    for s in range(segs):
        a = 2 * math.pi * s / segs
        for r, y in pts:
            verts.append((r * math.sin(a), y, r * math.cos(a)))
    for s in range(segs):
        s2 = (s + 1) % segs
        for i in range(n - 1):
            faces.append((s * n + i, s * n + i + 1, s2 * n + i + 1, s2 * n + i))
    o = mesh_obj(name, verts, faces, m, parent)
    o.data.validate()
    return o


def rbox(name, size, m, radius=0.08, parent=None, loc=(0, 0, 0)):
    """角の丸い箱（three.js の RoundedBoxGeometry）。size は three.js の (x, y, z)"""
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.active_object
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    b = o.modifiers.new("bevel", "BEVEL")
    b.width = radius
    b.segments = 3
    bpy.ops.object.modifier_apply(modifier="bevel")
    o.data.shade_smooth()
    o.name = name
    o.data.materials.append(m)
    o.location = loc
    return link(o, parent)


def sphere(name, r, m, scale=(1, 1, 1), parent=None, loc=(0, 0, 0), half=False):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=48, ring_count=24)
    o = bpy.context.active_object
    if half:   # 上半分（three.js の Y が上 = 作るときは Z が上なので Z<0 を消す）
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -1e-4], context="VERTS")
        bm.to_mesh(o.data)
        bm.free()
    # 作った形は Z が上なので、three.js の Y が上に直す
    o.data.transform(Matrix.Rotation(-math.pi / 2, 4, "X"))
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.shade_smooth()
    o.name = name
    o.data.materials.append(m)
    o.location = loc
    return link(o, parent)


def cyl(name, r1, r2, h, m, parent=None, loc=(0, 0, 0), verts=32):
    """Y 軸に沿った円柱・円すい（three.js の CylinderGeometry。r1 = 上、r2 = 下）"""
    bpy.ops.mesh.primitive_cone_add(radius1=r2, radius2=r1, depth=h, vertices=verts)
    o = bpy.context.active_object
    o.data.transform(Matrix.Rotation(-math.pi / 2, 4, "X"))
    o.data.shade_smooth()
    o.name = name
    o.data.materials.append(m)
    o.location = loc
    return link(o, parent)


def group(name, parent=None, loc=(0, 0, 0)):
    e = kit.empty(name, loc=loc)
    return link(e, parent)


def put(o, p, rot=(0, 0, 0), scale=None):
    o.location = p
    o.rotation_euler = rot
    if scale is not None:
        o.scale = scale if hasattr(scale, "__len__") else (scale, scale, scale)


def visible(o, on):
    for x in [o, *o.children_recursive]:
        x.hide_render = not on
        x.hide_viewport = not on


# ---- 置き場所（three.js 版と同じ） ------------------------------------------------
BOARD = V(-4.4, 0, 0.7)
PAN = V(0, 0.4, 0)
FLOOR = PAN.y + 0.12
PLATE = V(4.0, 0, 0.9)
PLATE_TOP = 0.12
RICE_BOWL = V(-5.6, 0, -2.2)
EGG_BOWL = V(-3.0, 0, -2.4)
KETCHUP = V(-1.7, 0, -2.6)
BUTTER_DISH = V(-4.3, 0, -2.5)

COL = {k: np.array(hexc(v)) for k, v in dict(
    onionRaw=0xf7f3ea, onionCooked=0xe9cf8e, chickenRaw=0xf0a596, chickenCooked=0xe7c296,
    rice=0xfbf8f0, riceRed=0xd9542f, eggRaw=0xf2a612, eggSet=0xf7cf45).items()}

# ---- 台所 --------------------------------------------------------------------------
wood_top = kit.wood("counter", hexc(0xa87d55), hexc(0xd9b48a), stretch=(0.15, 2.5, 0.15))
top = rbox("counter", (40, 1, 22), wood_top, radius=0.02, loc=(0, -0.5, 2))
wall = rbox("wall", (40, 20, 0.2), tiles("tiles"), radius=0.01, loc=(0, 10, -6.1))

board = rbox("board", (4.2, 0.28, 3.0), kit.wood("board", hexc(0xc9a274), hexc(0xe8c99a), stretch=(0.3, 4, 0.3)),
             radius=0.12, loc=BOARD + V(0, 0.14, 0))

knife = group("knife")
rbox("blade", (2.0, 0.6, 0.04), mat("steel", hexc(0xd8dde2), rough=0.25, metal=0.9), radius=0.01, parent=knife, loc=(-1.0, 0.3, 0))
rbox("handle", (1.2, 0.26, 0.22), mat("handle", hexc(0x3a2a22), rough=0.5), radius=0.08, parent=knife, loc=(0.6, 0.45, 0))

stove = group("stove")
rbox("stoveplate", (4.6, 0.2, 4.6), mat("stove", hexc(0x34343a), rough=0.4, metal=0.4), radius=0.1, parent=stove, loc=(0, 0.1, 0))
grate = mat("grate", hexc(0x111114), rough=0.6)
for i in range(4):
    a = i / 4 * math.pi * 2 + math.pi / 4
    arm = rbox(f"arm{i}", (0.9, 0.14, 0.14), grate, radius=0.02, parent=stove, loc=(math.cos(a) * 1.25, 0.32, math.sin(a) * 1.25))
    arm.rotation_euler = (0, -a, 0)
flame_mat = mat("flame", hexc(0x4f8dff), rough=0.5)
fb = flame_mat.node_tree.nodes["Principled BSDF"]
fb.inputs["Emission Color"].default_value = (*hexc(0x4f8dff), 1)
fb.inputs["Emission Strength"].default_value = 3.0
flames = []
for i in range(18):
    a = i / 18 * math.pi * 2
    f = cyl(f"flame{i}", 0.0, 0.07, 0.16, flame_mat, parent=stove, loc=(math.cos(a) * 0.75, 0.33, math.sin(a) * 0.75), verts=8)
    flames.append(f)

pan_root = group("pan")
r = 1.6
pts = [(r * i / 12, 0.12) for i in range(13)] + [(r + 0.05, 0.16), (r + 0.22, 0.5), (r + 0.28, 0.55), (r + 0.2, 0.55),
                                                (r + 0.13, 0.08), (r * 0.9, 0), (0.0, 0)]
lathe("panbody", pts, mat("pan", hexc(0x2b2b30), rough=0.45, metal=0.3), parent=pan_root)
ph = rbox("panhandle", (2.6, 0.22, 0.36), mat("panhandle", hexc(0x1c1c1f), rough=0.5), radius=0.1, parent=pan_root, loc=(r + 1.5, 0.52, 0))
ph.rotation_euler = (0, 0, 0.12)

porcelain = mat("porcelain", hexc(0xfbfaf6), rough=0.2, coat=0.8)


def plate_obj(name, rr, loc):
    pp = [(0, 0.1), (rr * 0.6, 0.1), (rr * 0.8, 0.14), (rr, 0.32), (rr + 0.05, 0.3), (rr * 0.82, 0.05), (rr * 0.55, 0.0), (0, 0.0)]
    o = lathe(name, pp, porcelain)
    o.location = loc
    return o


plate_obj("plate", 1.9, PLATE)
plate_obj("dish", 0.75, BUTTER_DISH)


def bowl_obj(name, rr, color, fill=None):
    g = group(name)
    pp = [(math.sin(i / 16 * math.pi / 2) * rr, (1 - math.cos(i / 16 * math.pi / 2)) * rr * 0.75) for i in range(17)]
    pp.append((rr - 0.06, rr * 0.75))
    pp += [(math.sin(i / 16 * math.pi / 2) * (rr - 0.08), (1 - math.cos(i / 16 * math.pi / 2)) * rr * 0.75 + 0.06) for i in range(16, -1, -1)]
    lathe(name + "_body", pp, mat(name + "_m", hexc(color), rough=0.25, coat=0.8), segs=64, parent=g)
    surf = None
    if fill is not None:
        surf = cyl(name + "_surf", rr * 0.88, rr * 0.88, 0.01, mat(name + "_fill", hexc(fill), rough=0.15, coat=0.8), parent=g, loc=(0, rr * 0.5, 0), verts=48)
    return g, surf


rice_bowl, _ = bowl_obj("ricebowl", 0.85, 0xf2efe8)
rice_in_bowl = sphere("riceinbowl", 0.72, mat("ricebowlrice", hexc(0xfbf8f0), rough=0.7), scale=(1, 0.55, 1), parent=rice_bowl, loc=(0, 0.42, 0), half=True)
egg_bowl, egg_surf = bowl_obj("eggbowl", 0.85, 0xe9eef2, 0xf3b52a)

kb = group("ketchup")
red = mat("ketchupred", hexc(0xd8261c), rough=0.3, coat=0.8)
cap_m = mat("cap", hexc(0xf2f2f0), rough=0.4)
sphere("kb_body", 0.42, red, scale=(1, 1.65, 1), parent=kb, loc=(0, 0.95, 0))
cyl("kb_label", 0.43, 0.43, 0.6, mat("label", hexc(0xf5eedc), rough=0.8), parent=kb, loc=(0, 0.9, 0))
cyl("kb_cap", 0.2, 0.3, 0.4, cap_m, parent=kb, loc=(0, 1.95, 0))
cyl("kb_tip", 0.0, 0.12, 0.3, cap_m, parent=kb, loc=(0, 2.3, 0))

butter_m = mat("butter", hexc(0xf7e39a), rough=0.45)
pool_m = mat("pool", hexc(0xf2cf5a), rough=0.1, coat=0.8, alpha=0.55)


def butter_obj(name):
    g = group(name)
    block = rbox(name + "_block", (0.7, 0.4, 0.5), butter_m, radius=0.08, parent=g, loc=(0, 0.2, 0))
    pool = cyl(name + "_pool", 1, 1, 0.005, pool_m, parent=g, loc=(0, 0.01, 0), verts=48)
    return g, block, pool


b1, b1_block, b1_pool = butter_obj("butter1")
b2, b2_block, b2_pool = butter_obj("butter2")


def melt(block, pool, k):
    k = float(clamp(k))
    sy = max(0.02, 1 - k)
    block.scale = (1 - 0.6 * k, sy, 1 - 0.5 * k)
    block.location = (0, 0.2 * sy, 0)
    visible(block, k < 0.98)
    s = 0.3 + 1.0 * float(ease_out(k))
    pool.scale = (s, 1, s)
    visible(pool, k > 0.02)


onion = group("onion")
sphere("onion_body", 0.55, mat("onionskin", hexc(0xe0a35a), rough=0.45, coat=0.4), scale=(1, 0.88, 1), parent=onion)
cyl("onion_tip", 0.0, 0.12, 0.3, mat("oniontip", hexc(0xb98245)), parent=onion, loc=(0, 0.55, 0), verts=12)
chicken = rbox("chicken", (1.2, 0.4, 0.85), mat("chicken", hexc(0xf0a596), rough=0.4, coat=0.5), radius=0.16)
ONION_AT = BOARD + V(0.75, 0.28, -0.25)
CHICKEN_AT = BOARD + V(-0.85, 0.28, 0.2)

# ---- 具と米粒（1つのメッシュにまとめ、numpy で動かす） ----------------------------------
rng = np.random.default_rng(20261128)


def template_box(size, radius):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.active_object
    o.scale = (size, size * 0.8, size)
    bpy.ops.object.transform_apply(scale=True)
    b = o.modifiers.new("b", "BEVEL")
    b.width = radius
    b.segments = 2
    bpy.ops.object.modifier_apply(modifier="b")
    return o


def template_grain():
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.028, segments=8, ring_count=5)
    o = bpy.context.active_object
    o.scale = (1, 1, 1.0 + 0.07 / 0.056 * 1.0)
    bpy.ops.object.transform_apply(scale=True)
    o.data.transform(Matrix.Rotation(-math.pi / 2, 4, "X"))
    return o


class Bits:
    """たくさんの小さな物（具・米粒）。頂点をまとめて動かす"""

    def __init__(self, name, tmpl, n, m):
        me = tmpl.data
        tv = np.array([v.co[:] for v in me.vertices])
        tf = [list(p.vertices) for p in me.polygons]
        bpy.data.objects.remove(tmpl)
        self.n, self.nv = n, len(tv)
        rot = rng.random((n, 3)) * 6.3
        self.local = np.stack([(np.array(Euler(r).to_matrix()) @ tv.T).T for r in rot])   # (n, nv, 3) 回した形
        faces = [[i * self.nv + j for j in f] for i in range(n) for f in tf]
        self.obj = mesh_obj(name, np.zeros((n * self.nv, 3)), faces, m)
        self.obj.data.color_attributes.new("col", "FLOAT_COLOR", "POINT")

    def set(self, pos, scale, colors):
        v = pos[:, None, :] + scale[:, None, None] * self.local
        self.obj.data.vertices.foreach_set("co", v.reshape(-1))
        c = np.concatenate([np.repeat(colors, self.nv, axis=0), np.ones((self.n * self.nv, 1))], axis=1)
        self.obj.data.color_attributes["col"].data.foreach_set("color", c.reshape(-1))   # 参照は毎回取り直す
        self.obj.data.update()


NO, NC, NG = 70, 34, 4200
onion_bits = Bits("onionbits", template_box(0.17, 0.03), NO, vcol_mat("bits_o", rough=0.3))
chicken_bits = Bits("chickenbits", template_box(0.24, 0.04), NC, vcol_mat("bits_c", rough=0.45))
rice = Bits("rice", template_grain(), NG, vcol_mat("bits_r", rough=0.4))


def bit_data(n, pile_at, pile_r, kind):
    a = rng.random(n) * math.pi * 2
    d = np.sqrt(rng.random(n)) * 1.25

    def dome(ax, ay, az):
        u = rng.random(n) * math.pi * 2
        v = np.arccos(1 - rng.random(n) * 0.98)
        k = 0.86 + 0.14 * rng.random(n)
        return np.stack([np.cos(u) * np.sin(v) * ax * k, np.cos(v) * ay * k, np.sin(u) * np.sin(v) * az * k], 1)

    D = dict(kind=kind, px=np.cos(a) * d, pz=np.sin(a) * d,
             py=rng.uniform(0.02, 0.18 if kind == "g" else 0.14, n),
             ph=rng.random(n) * 6.3, k=rng.random(n), dome=dome(1.0, 0.72, 1.0), oval=dome(0.5, 0.44, 1.0),
             appear=rng.random(n), mixRate=0.6 + 0.8 * rng.random(n), delay=rng.random(n))
    if pile_at is not None:
        D["pile"] = np.array(pile_at[:]) + np.stack([rng.uniform(-pile_r, pile_r, n), rng.uniform(0, 0.15, n),
                                                     rng.uniform(-pile_r * 0.7, pile_r * 0.7, n)], 1)
    return D


onion_data = bit_data(NO, ONION_AT + V(0.25, 0, 0.15), 0.45, "o")
chicken_data = bit_data(NC, CHICKEN_AT + V(-0.15, 0, 0.3), 0.4, "c")
rice_data = bit_data(NG, None, 0, "g")

# ---- 卵（極座標の網目） ---------------------------------------------------------------
RINGS, SEGS = 40, 128
base = [(0.0, 0.0)] + [(math.cos(s / SEGS * 2 * math.pi) * r / RINGS, math.sin(s / SEGS * 2 * math.pi) * r / RINGS)
                       for r in range(1, RINGS + 1) for s in range(SEGS)]
BASE = np.array(base)
faces = [(0, 1 + s, 1 + (s + 1) % SEGS) for s in range(SEGS)]
for rr_ in range(1, RINGS):
    for s in range(SEGS):
        a_ = 1 + (rr_ - 1) * SEGS + s
        b_ = 1 + (rr_ - 1) * SEGS + (s + 1) % SEGS
        faces.append((a_, b_, b_ + SEGS, a_ + SEGS))
egg_root = group("eggroot")
egg = mesh_obj("egg", np.zeros((len(base), 3)), faces, vcol_mat("egg", rough=0.3, coat=0.6), parent=egg_root)
egg.data.color_attributes.new("col", "FLOAT_COLOR", "POINT")
solid = egg.modifiers.new("solid", "SOLIDIFY")   # 裏から見えても破れないよう、ごく薄い厚みを付ける
solid.thickness = 0.02

# 包んだあとのオムライス
bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=96, ring_count=48)
omu = bpy.context.active_object
omu.data.transform(Matrix.Rotation(-math.pi / 2, 4, "X"))
for v in omu.data.vertices:
    x, y, z = v.co
    taper = (max(0.0, 1 - z * z)) ** 0.12
    v.co = (x * 0.72 * taper, (y * 0.25 if y < 0 else y) * 0.46 * taper, z * 1.25)
omu.data.shade_smooth()
omu.name = "omurice"
omu.data.materials.append(mat("omu", hexc(0xf5b520), rough=0.32, coat=0.7))
link(omu)


def omu_top(x, z):
    return 0.46 * max(0.0, 1 - z * z / 1.5625) ** 0.12 * math.sqrt(max(0.0, 1 - x * x / 0.5184 - z * z / 1.5625))


# ケチャップの山・仕上げの線・パセリ
blob = sphere("blob", 0.5, mat("blob", hexc(0xc8231a), rough=0.12, coat=0.8), half=True)
line_pts = []
for i in range(121):
    k = i / 120
    z = lerp(0.82, -0.82, k)
    x = math.sin(k * math.pi * 7) * 0.26 * math.sin(math.pi * min(1.0, k * 1.05))
    line_pts.append((x, omu_top(x, z) + 0.035, z))
cu = bpy.data.curves.new("ketchupline", "CURVE")
cu.dimensions = "3D"
cu.bevel_depth = 0.055
cu.bevel_resolution = 4
sp = cu.splines.new("POLY")
sp.points.add(len(line_pts) - 1)
for p_, (x, y, z) in zip(sp.points, line_pts):
    p_.co = (x, y, z, 1)
cu.use_fill_caps = True
garnish = group("garnish")
line = bpy.data.objects.new("ketchupline", cu)
kit.col().objects.link(line)
line.parent = garnish
cu.materials.append(mat("line", hexc(0xc61f17), rough=0.1, coat=1.0))
pars_m = mat("parsley", hexc(0x3f8a3a), rough=0.7)
pars = []
for i in range(40):
    o = rbox(f"pars{i}", (0.05, 0.04, 0.05), pars_m, radius=0.01, parent=garnish)
    o.rotation_euler = tuple(rng.random(3) * 6)
    pars.append((o, rng.uniform(-0.45, 0.45), rng.uniform(-0.95, 0.95), rng.random()))

# 注ぐ筋・へら・菜箸
k_stream = cyl("kstream", 1, 1, 1, mat("kstream", hexc(0xc8231a), rough=0.15, coat=0.8), verts=16)
e_stream = cyl("estream", 1, 1, 1, mat("estream", hexc(0xf3b52a), rough=0.15, coat=0.8), verts=16)


def set_stream(o, a, b, w):
    if w <= 0.001:
        visible(o, False)
        return
    visible(o, True)
    d = b - a
    o.location = a + d * 0.5
    o.rotation_euler = V(0, 1, 0).rotation_difference(d.normalized()).to_euler()
    o.scale = (w, d.length, w)


spatula = group("spatula")
wood_m = mat("woodtool", hexc(0xc79a62), rough=0.6)
cyl("sp_h", 0.06, 0.07, 2.6, wood_m, parent=spatula, loc=(0, 1.3, 0), verts=12)
rbox("sp_b", (0.62, 0.05, 0.5), wood_m, radius=0.02, parent=spatula)
chop = group("chop")
for dx in (-0.05, 0.05):
    cyl(f"chop{dx}", 0.025, 0.04, 2.6, mat("chopm", hexc(0x8a5a35)), parent=chop, loc=(dx, 1.3, 0), verts=8)

# 湯気ときらめき（カメラを向く板。中心ほど濃い丸）
def soft_mat(name, color, strength, additive=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    gr = nt.nodes.new("ShaderNodeTexGradient")
    gr.gradient_type = "SPHERICAL"
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (2, 2, 2)
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*color, 1)
    em.inputs["Strength"].default_value = strength
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = 1.0
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], gr.inputs["Vector"])
    nt.links.new(gr.outputs["Fac"], mul.inputs[0])
    nt.links.new(mul.outputs[0], mix.inputs["Fac"])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    m.surface_render_method = "BLENDED"
    return m, mul


def puffs(name, n, color, strength, parent_loc):
    g = group(name, loc=parent_loc)
    items = []
    for i in range(n):
        m, amt = soft_mat(f"{name}{i}", color, strength)
        bpy.ops.mesh.primitive_plane_add(size=1)
        o = bpy.context.active_object
        o.name = f"{name}{i}"
        o.data.materials.append(m)
        link(o, g)
        c = o.constraints.new("TRACK_TO")
        items.append((o, amt, c))
    return g, items


cam_data = bpy.data.cameras.new("cam")
cam_data.sensor_fit = "VERTICAL"
cam_data.angle = math.radians(30)
cam_data.shift_y = -0.08          # 字幕に料理が隠れないよう、絵を少し上へ（three.js の setViewOffset と同じ）
cam_data.clip_end = 200
cam_data.dof.use_dof = True
cam_data.dof.aperture_fstop = 4.0
cam = bpy.data.objects.new("cam", cam_data)
kit.col().objects.link(cam)
link(cam)
scene.camera = cam

pan_steam, pan_puffs = puffs("pansteam", 10, (1, 1, 1), 0.8, (0, 0, 0))
plate_steam, plate_puffs = puffs("platesteam", 14, (1, 1, 1), 0.8, PLATE + V(0, 0.4, 0))
spark_g, spark_items = puffs("spark", 14, hexc(0xfff1b8), 3.0, PLATE + V(0, 0.8, 0))
for _, _, c in pan_puffs + plate_puffs + spark_items:
    c.target = cam
    c.track_axis = "TRACK_Z"
    c.up_axis = "UP_Y"
steam_rng = np.random.default_rng(11)
STEAM_P = [(steam_rng.uniform(-0.8, 0.8), steam_rng.uniform(-0.6, 0.6), steam_rng.random(), steam_rng.uniform(0.6, 1.0)) for _ in range(14)]
SPARK_P = []
for _ in range(14):
    a = steam_rng.random() * math.pi * 2
    SPARK_P.append((V(math.cos(a), steam_rng.uniform(0.3, 1.0), math.sin(a) * 0.6), steam_rng.uniform(0, 0.35)))

# ---- 光 ------------------------------------------------------------------------
sun = kit.light("sun", "SUN", (0, 0, 0), 4.0, hexc(0xfff0dc))
sun.data.angle = math.radians(10)
sun.rotation_euler = Vector((-6, 4, 14)).to_track_quat("Z", "Y").to_euler()   # 窓（左上奥）から。three.js の (-6, 14, -4)
fill = kit.light("fill", "AREA", (5, -10, 6), 2500, hexc(0xdfe8ff), size=8, target=(0, 0, 0))

# ---- 段取りの時刻（three.js 版と同じ） ----------------------------------------------
T = {
    "chopOnion": (S[0]["start"], lerp(S[0]["start"], S[0]["end"], 0.55)),
    "chopChicken": (lerp(S[0]["start"], S[0]["end"], 0.55), S[0]["end"] + 0.1),
    "butter1": (S[1]["start"] - 0.4, S[1]["start"] + 0.1),
    "melt1": (S[1]["start"] + 0.1, S[1]["start"] + 1.0),
    "toPan": (S[1]["start"] + 0.2, S[1]["start"] + 1.2),
    "fry": (S[1]["start"] + 1.1, S[1]["end"] - 0.9),
    "riceBowl": (S[1]["end"] - 1.6, S[1]["end"] - 1.0),
    "riceFall": (S[1]["end"] - 1.0, S[1]["end"] + 0.1),
    "ketchupIn": (S[2]["start"] - 0.5, S[2]["start"]),
    "squeeze": (S[2]["start"] + 0.1, S[2]["end"] + 0.1),
    "ketchupOut": (S[2]["end"] + 0.2, S[2]["end"] + 0.8),
    "mix": (S[3]["start"], S[3]["end"]),
    "toPlate": (S[4]["start"] + 0.2, S[4]["start"] + 1.2),
    "butter2": (P[3]["start"] - 0.5, P[3]["start"]),
    "melt2": (P[3]["start"], P[3]["start"] + 0.8),
    "eggIn": (P[3]["start"] + 0.4, P[3]["start"] + 1.0),
    "pour": (P[3]["start"] + 1.1, S[5]["end"] - 0.3),
    "spread": (P[3]["start"] + 1.2, S[5]["end"]),
    "set": (S[6]["start"] - 0.6, S[6]["end"] - 0.4),
    "curd": (lerp(S[6]["start"], S[6]["end"], 0.35), S[6]["end"]),
    "toEgg": (S[7]["start"], S[7]["start"] + 1.0),
    "foldL": (S[7]["start"] + 1.1, S[7]["start"] + 1.9),
    "foldR": (S[7]["start"] + 1.7, S[7]["end"]),
    "flip": (S[8]["start"] + 0.3, S[8]["start"] + 1.3),
    "draw": (S[8]["start"] + 1.7, S[8]["start"] + 3.0),
    "garnish": (S[8]["start"] + 3.0, S[8]["start"] + 3.4),
    "done": (S[8]["end"] - 1.4, END),
}


def sg(t, key):
    return float(seg(t, *T[key]))


SHOTS = [
    (0, V(-4.2, 10.5, 9.5), V(-4.2, 0.2, -0.8)),
    (S[0]["start"] - 0.1, V(-4.3, 6.4, 6.4), V(-4.3, 0.4, 0.4)),
    (S[0]["end"], V(-4.3, 5.6, 5.4), V(-4.3, 0.4, 0.5)),
    (S[1]["start"] + 0.6, V(-0.6, 6.4, 6.4), V(-0.4, 0.5, 0.2)),
    (S[1]["end"], V(0, 5.8, 5.6), V(0, 0.5, 0.2)),
    (S[3]["start"], V(0, 5.3, 4.8), V(0, 0.5, 0.1)),
    (S[3]["end"], V(0.4, 5.0, 4.6), V(0, 0.5, 0.1)),
    (S[4]["start"] + 0.6, V(2.0, 7.4, 7.6), V(2.0, 0.3, 0.4)),
    (S[4]["end"], V(2.0, 7.4, 7.6), V(2.0, 0.3, 0.4)),
    (P[3]["start"] + 0.3, V(0, 5.6, 5.4), V(0, 0.5, 0.1)),
    (S[5]["end"], V(0, 5.0, 4.6), V(0, 0.5, 0.1)),
    (S[6]["end"], V(0, 4.6, 4.2), V(0, 0.5, 0.1)),
    (S[7]["start"] + 0.4, V(2.0, 7.0, 7.2), V(2.0, 0.3, 0.4)),
    (S[7]["start"] + 1.0, V(0, 4.6, 4.4), V(0, 0.5, 0.1)),
    (S[7]["end"], V(0, 4.8, 4.6), V(0, 0.5, 0.1)),
    (S[8]["start"] + 0.3, V(2.0, 6.6, 7.0), V(2.0, 0.3, 0.4)),
    (S[8]["start"] + 1.6, V(4.0, 5.4, 5.4), V(4.0, 0.4, 0.8)),
    (S[8]["start"] + 3.2, V(4.0, 4.6, 4.6), V(4.0, 0.4, 0.8)),
    (END, V(5.6, 2.8, 4.6), V(4.0, 0.55, 0.8)),
]


def cam_at(t):
    i = 1
    while i < len(SHOTS) - 1 and t > SHOTS[i][0]:
        i += 1
    t0, p0, q0 = SHOTS[i - 1]
    t1, p1, q1 = SHOTS[i]
    k = float(ease_io(seg(t, t0, t1)))
    return p0.lerp(p1, k), q0.lerp(q1, k)


# ---- 毎コマの姿 -----------------------------------------------------------------
def fry_shake(t):
    k = sg(t, "fry")
    on = 1.0 if 0 < k < 1 else 0.0
    return on * math.sin(t * 14) * 0.06


def place_bits(bits, D, t, color_fn):
    n = len(D["px"])
    to_pan, fry_k, mix_k = sg(t, "toPan"), sg(t, "fry"), sg(t, "mix")
    plate_k, egg_k = sg(t, "toPlate"), sg(t, "toEgg")
    dx = fry_shake(t)
    ang = float(ease_io(mix_k)) * math.pi * 3.2 * D["mixRate"]
    rr = np.hypot(D["px"], D["pz"])
    a0 = np.arctan2(D["pz"], D["px"]) + ang
    mixing = 1.0 if 0 < mix_k < 1 else 0.0
    r2 = clamp(rr + 0.12 * np.sin(ang * 0.8 + D["ph"]) * mixing, 0.05, 1.28)
    toss = (np.maximum(0, np.sin(t * 7 + D["ph"])) ** 6 * 0.35 if 0 < fry_k < 1 else 0) + np.abs(np.sin(ang * 2 + D["ph"])) * 0.08 * mixing
    in_pan = np.stack([PAN.x + dx + np.cos(a0) * r2, FLOOR + D["py"] + toss, PAN.z + np.sin(a0) * r2], 1)
    on_plate = np.array([PLATE.x, PLATE_TOP, PLATE.z]) + D["dome"]
    on_egg = np.array([PAN.x, FLOOR + 0.04, PAN.z]) + D["oval"]

    def arcs(a, b, k, lift):
        return a + (b - a) * k[:, None] + np.stack([np.zeros(n), np.sin(np.pi * k) * lift, np.zeros(n)], 1)

    scale = np.ones(n)
    if D["kind"] == "g":
        f0 = lerp(T["riceFall"][0], T["riceFall"][1] - 0.35, D["appear"])
        fk = clamp((t - f0) / 0.35)
        start = np.stack([PAN.x + 0.35 + D["px"] * 0.15, np.full(n, FLOOR + 2.0), PAN.z - 0.2 + D["pz"] * 0.15], 1)
        p = start + (in_pan - start) * ease_in(fk)[:, None]
        scale = np.where(fk <= 0, 0.0, 1.0)
    else:
        c0, c1 = T["chopOnion"] if D["kind"] == "o" else T["chopChicken"]
        a_ = lerp(c0, c1, D["appear"] * 0.9)
        scale = back_out(clamp((t - a_) / 0.15))
        t0 = lerp(T["toPan"][0], T["toPan"][1] - 0.5, D["delay"])
        tk = clamp((t - t0) / 0.5)
        p = np.where((tk <= 0)[:, None], D["pile"], arcs(D["pile"], in_pan, ease_io(tk), 2.2))
    if plate_k > 0:
        p = arcs(in_pan, on_plate, ease_io(clamp(plate_k * 1.15 - D["delay"] * 0.15)), 1.6)
    if egg_k > 0:
        p = arcs(on_plate, on_egg, ease_io(clamp(egg_k * 1.15 - D["delay"] * 0.15)), 1.6)
    if t > T["foldR"][1] + 0.05:
        scale = np.zeros(n)
    bits.set(p, scale, color_fn(D))


def update_egg(t):
    spread = float(ease_out(sg(t, "spread")))
    set_k, curd_k = sg(t, "set"), sg(t, "curd")
    fl, fr = float(ease_io(sg(t, "foldL"))), float(ease_io(sg(t, "foldR")))
    rmax = 1.42 * spread
    u, v = BASE[:, 0], BASE[:, 1]
    d = np.hypot(u, v)
    x, z = u * rmax, v * rmax * 0.92
    y = np.full_like(x, FLOOR + 0.03)
    y += np.sin(d * 18 - t * 9) * 0.02 * (1 - float(seg(t, T["spread"][0] + 0.5, T["spread"][1] + 0.8))) * spread
    curd = np.sin(u * 9.1 + 1.3) * np.sin(v * 8.3 + 0.4) + np.sin(u * 15.7 + v * 11.9) * 0.5
    y += np.maximum(0, curd) * 0.11 * curd_k * (1 - smooth((d - 0.55) / 0.3))
    xf, h = 0.58, 0.5
    lh = math.pi * math.sqrt((xf * xf + h * h) / 2)
    side = np.where(x > 0, fr, fl)
    ax = np.abs(x)
    m = (ax > xf) & (side > 0)
    if m.any():
        zc = clamp(1 - z[m] ** 2 / 1.5625, 0.3, 1)
        a = xf * np.sqrt(zc) + 0.02
        hh = h * np.sqrt(zc) + np.where(x[m] > 0, 0.04, 0)
        s = ax[m] - xf
        phi = s / lh * math.pi
        alpha = side[m] * np.minimum(phi, math.pi * 0.62) + 1e-4
        on = phi <= alpha
        ex, ey = a * np.cos(alpha), hh * np.sin(alpha)
        tx, ty = -a * np.sin(alpha), hh * np.cos(alpha)
        tlen = np.hypot(tx, ty)
        rest = s - alpha / math.pi * lh
        px_ = np.where(on, a * np.cos(phi), ex + tx / tlen * rest)
        py_ = np.where(on, hh * np.sin(phi), ey + ty / tlen * rest)
        x[m] = np.sign(x[m]) * px_
        y[m] = FLOOR + 0.04 + py_
        z[m] = z[m] * lerp(1, 0.82, side[m])
    co = np.stack([PAN.x + x, y, PAN.z + z], 1)
    egg.data.vertices.foreach_set("co", co.reshape(-1))
    k = clamp(smooth((d - (1 - set_k * 1.1)) / 0.18) * set_k + curd_k * 0.35)
    c = COL["eggRaw"] + (COL["eggSet"] - COL["eggRaw"]) * k[:, None]
    egg.data.color_attributes["col"].data.foreach_set("color", np.concatenate([c, np.ones((len(c), 1))], 1).reshape(-1))
    egg.data.update()
    return spread > 0.001


def update(t):
    p, q = cam_at(t)
    p = q + (p - q) * 1.3
    cam.location = p
    f = (q - p).normalized()          # three.js の lookAt と同じ（上は Y。to_track_quat は Z を上とみなすので使わない）
    x = f.cross(V(0, 1, 0)).normalized()
    y = x.cross(f)
    cam.rotation_euler = Matrix((x, y, -f)).transposed().to_euler()
    cam_data.dof.focus_distance = (p - q).length

    on = float(smooth(seg(t, T["butter1"][0] - 0.5, T["butter1"][0]))) * (1 - float(smooth(seg(t, S[8]["start"] + 1.4, S[8]["start"] + 2.0))))
    for i, f in enumerate(flames):
        s = on * (0.8 + 0.25 * math.sin(t * 23 + i * 1.7) + 0.1 * math.sin(t * 41 + i))
        f.scale = (1, max(0.001, s), 1)
        visible(f, on > 0.01)

    dx = fry_shake(t)
    fk = float(seg(t, T["flip"][0] - 0.5, T["flip"][1] + 0.6))
    lift = math.sin(math.pi * fk)
    put(pan_root, V(PAN.x + dx + lift * 2.2, PAN.y + lift * 1.4, PAN.z + lift * 0.5), (0, 0, -lift * 0.9))

    def chopping(a, b, at, w):
        k = float(seg(t, a, b))
        if k <= 0 or k >= 1:
            return None
        return V(at.x + 0.3 - k * w, at.y + 0.1 + abs(math.sin(t * math.pi * 4.5)) * 0.55, at.z)

    kp = chopping(*T["chopOnion"], ONION_AT, 1.0) or chopping(*T["chopChicken"], CHICKEN_AT, 1.1)
    if kp:
        put(knife, kp + V(0.9, 0, 0), (0, 0.15, -0.08))
    else:
        put(knife, BOARD + V(0.3, 0.3, 1.15), (math.pi / 2, 0, 0.05))

    ok, ck = sg(t, "chopOnion"), sg(t, "chopChicken")
    put(onion, ONION_AT + V(-ok * 0.4, 0.3 * (1 - ok), 0), scale=max(0.0001, 1 - ok))
    visible(onion, ok < 0.99)
    put(chicken, CHICKEN_AT + V(-ck * 0.4, 0.2 * (1 - ck), 0), scale=(max(0.001, 1 - ck), max(0.001, 1 - ck * 0.6), 1))
    visible(chicken, ck < 0.99)

    def put_butter(g, block, pool, slot, ka, km, until):
        k = sg(t, ka)
        a = BUTTER_DISH + V(slot, 0.14, 0)
        b = V(PAN.x + 0.2, FLOOR, PAN.z + 0.1)
        put(g, a if k <= 0 else arc(a, b, float(ease_io(k)), 1.8), (0, slot * 2 + k * 3, 0))
        visible(g, t < until)
        if t < until:
            melt(block, pool, sg(t, km))
    put_butter(b1, b1_block, b1_pool, -0.25, "butter1", "melt1", T["mix"][0])
    put_butter(b2, b2_block, b2_pool, 0.25, "butter2", "melt2", T["spread"][0] + 0.6)

    go, back = sg(t, "riceBowl"), float(seg(t, T["riceFall"][1], T["riceFall"][1] + 0.6))
    over = V(PAN.x + 0.9, FLOOR + 2.0, PAN.z - 0.4)
    put(rice_bowl, arc(over, RICE_BOWL, float(ease_io(back)), 1) if back > 0 else arc(RICE_BOWL, over, float(ease_io(go)), 1.5),
        (0, 0, float(ease_io(seg(t, T["riceFall"][0] - 0.2, T["riceFall"][0] + 0.2))) * (1 - back) * 2.0))
    visible(rice_in_bowl, t < T["riceFall"][0] + 0.3)

    # ケチャップ
    go, back = sg(t, "ketchupIn"), sg(t, "ketchupOut")
    over = V(PAN.x + 0.2, FLOOR + 3.0, PAN.z)
    draw_k = sg(t, "draw")
    d_go, d_back = float(seg(t, T["draw"][0] - 0.6, T["draw"][0])), float(seg(t, T["draw"][1] + 0.1, T["draw"][1] + 0.7))
    if d_go > 0:
        tip = line_pts[min(len(line_pts) - 1, int(draw_k * (len(line_pts) - 1)))]
        at_tip = V(PLATE.x + tip[0], PLATE_TOP + 0.13 + omu_top(tip[0], tip[2]) + 2.65, PLATE.z + tip[2])
        pos = arc(at_tip, KETCHUP, float(ease_io(d_back)), 1) if d_back > 0 else arc(KETCHUP, at_tip if draw_k > 0 else V(PLATE.x, 2.9, PLATE.z), float(ease_io(d_go)), 1.5)
        flip = (1 - d_back) * float(smooth(d_go))
    else:
        pos = arc(over, KETCHUP, float(ease_io(back)), 1) if back > 0 else arc(KETCHUP, over, float(ease_io(go)), 1.5)
        flip = (1 - back) * float(smooth(go))
    sq = sg(t, "squeeze")
    put(kb, pos, (0, 0, flip * math.pi), scale=(1 + 0.08 * math.sin(t * 20) * sq * (1 if t < T["squeeze"][1] else 0), 1, 1))
    set_stream(k_stream, pos + V(0, -2.45, 0), V(PAN.x + 0.2, FLOOR + 0.35, PAN.z), 0.07 if 0 < sq < 1 else 0)
    s = float(ease_out(sq)) * (1 - float(smooth(seg(t, T["mix"][0], lerp(*T["mix"], 0.7)))))
    visible(blob, s > 0.01)
    put(blob, V(PAN.x + 0.2, FLOOR + 0.25, PAN.z), scale=(max(s, 1e-3), max(s * 0.45, 1e-3), max(s, 1e-3)))

    k = float(seg(t, T["mix"][0] - 0.3, T["mix"][1] + 0.3))
    visible(spatula, 0 < k < 1)
    a = t * 5.5
    put(spatula, V(PAN.x + math.cos(a) * 0.65, FLOOR + 0.3 + (1 - math.sin(math.pi * k)) * 2, PAN.z + math.sin(a) * 0.55), (0.5, -a, 0.35))

    mix_k, fry_k = sg(t, "mix"), sg(t, "fry")

    def blend(c0, c1, k):
        return COL[c0] + (COL[c1] - COL[c0]) * k[:, None]

    place_bits(onion_bits, onion_data, t, lambda D: blend("onionRaw", "onionCooked", smooth(fry_k * 1.3 - D["k"] * 0.3)) * (1 - 0.35 * smooth(mix_k * 1.4 - D["k"] * 0.4))[:, None] + COL["riceRed"] * (0.35 * smooth(mix_k * 1.4 - D["k"] * 0.4))[:, None])
    place_bits(chicken_bits, chicken_data, t, lambda D: blend("chickenRaw", "chickenCooked", smooth(fry_k * 1.2 - D["k"] * 0.2)) * (1 - 0.3 * smooth(mix_k * 1.4 - D["k"] * 0.4))[:, None] + COL["riceRed"] * (0.3 * smooth(mix_k * 1.4 - D["k"] * 0.4))[:, None])
    place_bits(rice, rice_data, t, lambda D: blend("rice", "riceRed", smooth(mix_k * 1.5 - D["delay"] * 0.5)))

    # 溶き卵
    go, back = sg(t, "eggIn"), float(seg(t, T["pour"][1], T["pour"][1] + 0.6))
    over = V(PAN.x - 0.9, FLOOR + 1.9, PAN.z - 0.3)
    put(egg_bowl, arc(over, EGG_BOWL, float(ease_io(back)), 1) if back > 0 else arc(EGG_BOWL, over, float(ease_io(go)), 1.5),
        (0, 0, -float(ease_io(seg(t, T["pour"][0] - 0.3, T["pour"][0] + 0.1))) * (1 - back) * 1.9))
    visible(egg_surf, t < T["pour"][1])
    pk = sg(t, "pour")
    set_stream(e_stream, over + V(0.75, 0.1, 0), V(PAN.x - 0.1, FLOOR + 0.05, PAN.z),
               0.12 * math.sin(math.pi * min(1, pk * 1.3)) + 0.02 if 0 < pk < 1 else 0)
    k = float(seg(t, T["curd"][0] - 0.3, T["curd"][1] + 0.2))
    visible(chop, 0 < k < 1)
    a = t * 7
    put(chop, V(PAN.x + math.cos(a) * 0.4, FLOOR + 0.05 + (1 - math.sin(math.pi * k)) * 2, PAN.z + math.sin(a * 1.3) * 0.35), (0.35, 0, -0.3))
    egg_on = update_egg(t)

    # 返す
    kk = float(ease_io(sg(t, "flip")))
    D_, OMU_C = 0.15, 0.1
    p0 = V(PAN.x, FLOOR + OMU_C + D_, PAN.z)
    p1 = V(PLATE.x, PLATE_TOP + 0.13 - D_, PLATE.z)
    pivot = p0.lerp(p1, kk) + V(0, math.sin(math.pi * kk) * 2.4, 0)
    put(egg_root, pivot, (0, 0, -kk * math.pi))
    egg.location = -p0
    visible(egg, egg_on and kk < 0.5)
    visible(omu, kk >= 0.5)
    sk = float(seg(t, T["flip"][1], T["flip"][1] + 0.5))
    settle = 1 - 0.1 * math.sin(sk * math.pi * 2) * (1 - sk)
    rot = Euler((0, 0, -kk * math.pi))
    off = V(0, -D_, 0)
    off.rotate(rot)
    put(omu, pivot + off, (0, 0, -kk * math.pi + math.pi), scale=(1, settle, 1))

    # 仕上げ
    k = sg(t, "draw")
    put(garnish, V(PLATE.x, PLATE_TOP + 0.13, PLATE.z))
    visible(line, k > 0)
    cu.bevel_factor_end = max(0.001, k)
    gk = sg(t, "garnish")
    for o, x, z, dd in pars:
        q_ = float(clamp(gk * 1.4 - dd * 0.4))
        o.location = (x, omu_top(x, z) + 0.04 + (1 - float(ease_in(q_))) * 1.5, z)
        visible(o, q_ > 0)

    # 湯気ときらめき
    pan_steam.location = (pan_root.location.x, FLOOR + 0.2, pan_root.location.z)
    amt_pan = 0.6 * float(seg(t, T["fry"][0], T["fry"][0] + 1)) * (1 - float(seg(t, T["flip"][0], T["flip"][0] + 0.5)))
    amt_plate = float(seg(t, T["flip"][1], T["flip"][1] + 1))
    for items, amt in ((pan_puffs, amt_pan), (plate_puffs, amt_plate)):
        for (o, mul, _), (x, z, ph_, spd) in zip(items, STEAM_P):
            kk2 = (t * 0.35 * spd + ph_) % 1
            o.location = (x + math.sin(t * 1.3 + ph_ * 6) * 0.25 * kk2, 0.3 + kk2 * 2.6, z)
            o.scale = [0.5 + kk2 * 1.3] * 3
            mul.inputs[1].default_value = amt * 0.32 * math.sin(math.pi * kk2)
            visible(o, amt > 0.01)
    dk = sg(t, "done")
    for (o, mul, _), (dirv, dl) in zip(spark_items, SPARK_P):
        q_ = float(clamp((dk - dl) / 0.65))
        o.location = dirv * (0.6 + 1.4 * float(ease_out(q_)))
        o.scale = [max(1e-3, 0.3 * math.sin(math.pi * q_))] * 3
        mul.inputs[1].default_value = math.sin(math.pi * q_)
        visible(o, 0 < q_ < 1)


def on_frame(sc, *_):
    update((sc.frame_current - 1) / args.fps)


bpy.app.handlers.frame_change_pre.clear()
bpy.app.handlers.frame_change_pre.append(on_frame)
kit.render(args, scene, tl.F)
