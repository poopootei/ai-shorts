"""「おまけの多い店」（20261127-003）の 3D の舞台。Blender の中で動かす（scripts/render_3d.py から）。

断面の小さな駄菓子屋（床と壁2枚）。奥の壁にお菓子の棚、右にカウンター。店主（old_man）と私（young_man）。
1段落：ガムを受け取ると、あめ玉が3つ。ラムネとノート。
2段落：ガムに電子レンジ → 次の日はたんす → 私は怖くなって出ていく。
3段落：ひと月後、棚が空で段ボール。店主がガムを差し出し「この店です」→ 旅行かばんで出ていく
      → 翌朝、カウンターの中に私。ガムを持って首をかしげる。
人形は自前の4体（D-031）。動きは timing.json の文の時刻に合わせる。
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy  # noqa: E402
import kit  # noqa: E402
from kit import ball, box, empty, interp, light, material, rod, wood  # noqa: E402

args = kit.parse_args()
tl = kit.Timeline(args.timing, args.fps)
S, F, DURATION = tl.S, tl.F, tl.duration
scene = kit.setup_scene(args, DURATION, world_color=(0.03, 0.03, 0.035))
PI = math.pi


def glass(name, tint=(0.80, 0.90, 0.92), alpha=0.28):
    m = material(name, tint, rough=0.08)
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Alpha"].default_value = alpha
    if hasattr(m, "surface_render_method"):
        m.surface_render_method = "BLENDED"
    else:
        m.blend_method = "BLEND"
    return m


M = {
    "floor": wood("floor", (0.18, 0.11, 0.06), (0.36, 0.22, 0.11)),
    "wall": material("wall", (0.66, 0.60, 0.48), rough=0.95),
    "wall_cut": material("wall_cut", (0.24, 0.21, 0.18), rough=0.9),
    "shelf": wood("shelf", (0.22, 0.12, 0.05), (0.42, 0.26, 0.12), stretch=(16.0, 1.0, 1.0)),
    "counter": wood("counter", (0.26, 0.14, 0.06), (0.48, 0.30, 0.14), stretch=(1.0, 14.0, 1.0)),
    "frame": material("frame", (0.88, 0.85, 0.78), rough=0.5),
    "window": material("window", (0.05, 0.05, 0.05), emission=(1.0, 0.86, 0.60), strength=1.2),
    "sign": material("sign", (0.55, 0.10, 0.08), rough=0.6),
    "sign_text": material("sign_text", (0.98, 0.95, 0.85), rough=0.6),
    "glass": glass("glass"),
    "lid": material("lid", (0.85, 0.20, 0.15), rough=0.4),
    "gum": material("gum", (0.20, 0.55, 0.30), rough=0.5),
    "gum_band": material("gum_band", (0.95, 0.92, 0.80), rough=0.6),
    "ramune": glass("ramune", tint=(0.35, 0.75, 0.80), alpha=0.6),
    "note": material("note", (0.92, 0.88, 0.40), rough=0.7),
    "micro": material("micro", (0.88, 0.88, 0.86), rough=0.35),
    "micro_door": material("micro_door", (0.06, 0.06, 0.07), rough=0.15),
    "tansu": wood("tansu", (0.30, 0.16, 0.07), (0.52, 0.31, 0.15), stretch=(1.0, 1.0, 10.0)),
    "metal": material("metal", (0.10, 0.09, 0.08), rough=0.35),
    "cardboard": material("cardboard", (0.55, 0.40, 0.24), rough=0.9),
    "tape": material("tape", (0.70, 0.60, 0.42), rough=0.5),
    "suitcase": material("suitcase", (0.45, 0.12, 0.10), rough=0.45),
    "shade": material("shade", (0.95, 0.85, 0.65), rough=0.6, emission=(1.0, 0.74, 0.44), strength=2.5),
}
CANDY = [material(f"candy_{i}", c, rough=0.35) for i, c in enumerate(
    [(0.85, 0.15, 0.20), (0.95, 0.65, 0.10), (0.25, 0.55, 0.85), (0.40, 0.75, 0.30), (0.80, 0.40, 0.70),
     (0.95, 0.85, 0.30)])]

# ---- 部屋 --------------------------------------------------------------------

box("floor", (4.6, 4.6, 0.2), (0, 0, -0.1), M["floor"], bevel=0.0)
box("floor_cut", (4.62, 4.62, 0.12), (0, 0, -0.27), M["wall_cut"], bevel=0.0)
box("wall_back", (4.6, 0.2, 2.9), (0, 2.1, 1.45), M["wall"], bevel=0.0)
box("wall_left", (0.2, 4.8, 2.9), (-2.3, -0.1, 1.45), M["wall"], bevel=0.0)
box("wall_back_top", (4.62, 0.22, 0.04), (0, 2.1, 2.92), M["wall_cut"], bevel=0.0)
box("wall_left_top", (0.22, 4.82, 0.04), (-2.3, -0.1, 2.92), M["wall_cut"], bevel=0.0)
box("baseboard_b", (4.6, 0.03, 0.1), (0, 1.985, 0.05), M["frame"], bevel=0.0)
box("baseboard_l", (0.03, 4.6, 0.1), (-2.185, -0.1, 0.05), M["frame"], bevel=0.0)
box("window_frame", (0.06, 1.2, 1.3), (-2.19, -0.4, 1.6), M["frame"], bevel=0.01)
win = box("window", (0.06, 1.06, 1.16), (-2.17, -0.4, 1.6), M["window"], bevel=0.0)
box("window_bar", (0.07, 0.04, 1.16), (-2.16, -0.4, 1.6), M["frame"], bevel=0.0)

# お菓子の棚（奥の壁。背板は巾木より手前に置く。同じ面で重なるとちらつく）
SHELF_X0, SHELF_X1, SHELF_Y = -1.95, 0.35, 1.76
SHELF_Z = (0.45, 0.85, 1.25, 1.65)
SHELF_D = 0.32
sx = (SHELF_X0 + SHELF_X1) / 2
sw = SHELF_X1 - SHELF_X0
for i, z in enumerate(SHELF_Z):
    box(f"shelf_{i}", (sw, SHELF_D, 0.03), (sx, SHELF_Y, z), M["shelf"], bevel=0.004)
for i, x in enumerate((SHELF_X0, sx, SHELF_X1)):
    box(f"shelf_side_{i}", (0.03, SHELF_D, 1.85), (x, SHELF_Y, 0.925), M["shelf"], bevel=0.004)
box("shelf_back", (sw, 0.02, 1.85), (sx, SHELF_Y + SHELF_D / 2, 0.925), M["shelf"], bevel=0.0)

# 棚のお菓子（小さな箱と袋）。ひと月後には消える
goods = []
for zi, z in enumerate(SHELF_Z[:3]):
    x = SHELF_X0 + 0.1
    k = 0
    while x < SHELF_X1 - 0.1:
        w = 0.10 + 0.05 * ((k * 7 + zi * 3) % 3)
        h = 0.10 + 0.06 * ((k * 5 + zi) % 3)
        if abs(x + w / 2 - sx) > 0.04 and abs(x - sx) > 0.04:
            goods.append(box(f"good_{zi}_{k}", (w - 0.02, 0.14, h), (x + w / 2, SHELF_Y - 0.03, z + 0.015 + h / 2),
                             CANDY[(k * 3 + zi * 2) % len(CANDY)], bevel=0.008))
        x += w
        k += 1

# 看板「駄菓子」（棚の上の壁）
box("sign", (1.2, 0.04, 0.36), (sx, 1.99, 2.3), M["sign"], bevel=0.01)
kit.text("sign_text", "だがし", 0.22, (sx, 1.965, 2.3), M["sign_text"], rot=(PI / 2, 0, 0))

# カウンター（右。奥行きが Y）
CX, CY, CTOP = 1.05, 0.45, 0.85
box("counter", (0.5, 1.4, CTOP), (CX, CY, CTOP / 2), M["counter"], bevel=0.01)
box("counter_top", (0.58, 1.48, 0.04), (CX, CY, CTOP + 0.02), M["shelf"], bevel=0.006)
TOP = CTOP + 0.04

# カウンターの上のガラスの瓶（あめ玉入り）
for j, y in enumerate((0.95, 1.08)):
    rod(f"jar_{j}", 0.07, 0.2, (CX + 0.08, y, TOP + 0.1), M["glass"])
    rod(f"jar_lid_{j}", 0.072, 0.025, (CX + 0.08, y, TOP + 0.212), M["lid"])
    for q in range(7):
        ball(f"jar_{j}_c{q}", 0.022, (CX + 0.08 + 0.03 * math.cos(q * 1.9), y + 0.03 * math.sin(q * 1.9),
                                       TOP + 0.03 + 0.025 * (q % 3)), CANDY[(q + j) % len(CANDY)])

# 吊りランプ
rod("lamp_cord", 0.006, 0.7, (CX - 0.1, 0.3, 2.55), M["metal"])
kit.cone("lamp_shade", 0.24, 0.05, 0.2, (CX - 0.1, 0.3, 2.12), M["shade"])

# ---- 小物 --------------------------------------------------------------------


def gum(name, loc=(0, 0, 0), parent=None):
    """ガム（細長い箱）。原点が真ん中、長い向きが +Z（握る軸）。"""
    root = empty(name, loc, parent=parent)
    box(f"{name}_body", (0.036, 0.020, 0.115), (0, 0, 0.02), M["gum"], parent=root, bevel=0.003)
    box(f"{name}_band", (0.038, 0.022, 0.03), (0, 0, 0.035), M["gum_band"], parent=root, bevel=0.0)
    return root


def pop(obj, t, on=True, dur=0.25):
    """ぽんと出す（大きさ 0 → 1）／消す。"""
    s = obj.scale.copy()
    if on:
        kit.show(obj, F(t), True)
        obj.scale = (0.001,) * 3
        obj.keyframe_insert("scale", frame=F(t))
        obj.scale = s * 1.12
        obj.keyframe_insert("scale", frame=F(t + dur * 0.7))
        obj.scale = s
        obj.keyframe_insert("scale", frame=F(t + dur))
    else:
        obj.keyframe_insert("scale", frame=F(t))
        obj.scale = (0.001,) * 3
        obj.keyframe_insert("scale", frame=F(t + dur))
        obj.scale = s
        kit.show(obj, F(t + dur), False)


g_ob = gum("g_ob")            # 店主の手のガム
g_me = gum("g_me")            # 私の手のガム
g_last = gum("g_last")        # ひと月後に差し出すガム
g_end = gum("g_end")          # 最後に私が持つガム

candies = [ball(f"candy_put_{k}", 0.022, (CX - 0.2 + 0.05 * k, 0.05 + 0.02 * k, TOP + 0.022), CANDY[k])
           for k in range(3)]
ramune = empty("ramune", (CX - 0.18, 0.45, TOP))
rod("ramune_body", 0.032, 0.17, (0, 0, 0.085), M["ramune"], parent=ramune)
rod("ramune_neck", 0.018, 0.05, (0, 0, 0.19), M["ramune"], parent=ramune)
ball("ramune_ball", 0.012, (0, 0, 0.17), M["glass"], parent=ramune)
note = box("note", (0.15, 0.21, 0.012), (CX - 0.12, 0.05, TOP + 0.006), M["note"], bevel=0.002, rot=(0, 0, 0.2))

# 電子レンジ（カウンターの手前の端）
micro = empty("micro", (CX - 0.06, 0.08, TOP))
box("micro_body", (0.36, 0.48, 0.28), (0, 0, 0.14), M["micro"], parent=micro, bevel=0.015)
box("micro_door", (0.005, 0.32, 0.2), (-0.181, 0.04, 0.14), M["micro_door"], parent=micro, bevel=0.0)
box("micro_panel", (0.005, 0.08, 0.2), (-0.181, -0.17, 0.14), M["metal"], parent=micro, bevel=0.0)
micro.rotation_euler.z = 0.15

# たんす（私の横の床）
tansu = empty("tansu", (-0.35, 0.65, 0))
box("tansu_body", (0.45, 0.8, 1.05), (0, 0, 0.525), M["tansu"], parent=tansu, bevel=0.01)
for d in range(4):
    z = 0.16 + 0.25 * d
    box(f"tansu_drawer_{d}", (0.01, 0.74, 0.2), (-0.228, 0, z), M["shelf"], parent=tansu, bevel=0.003)
    for sy in (-1, 1):
        box(f"tansu_pull_{d}{sy}", (0.02, 0.08, 0.02), (-0.24, sy * 0.2, z), M["metal"], parent=tansu, bevel=0.0)
tansu.rotation_euler.z = -0.35

# ひと月後：段ボールと旅行かばん
boxes = []
for k, (x, y, z, s) in enumerate([(-1.2, 1.25, 0, 0.5), (-1.2, 1.25, 0.42, 0.42), (-0.6, 1.3, 0, 0.45),
                                    (0.45, 1.25, 0, 0.42)]):
    b = empty(f"cbox_{k}", (x, y, z), rot=(0, 0, 0.1 * k))
    box(f"cbox_{k}_b", (s, s * 0.8, s * 0.8), (0, 0, s * 0.4), M["cardboard"], parent=b, bevel=0.01)
    box(f"cbox_{k}_t", (s + 0.005, 0.06, 0.005), (0, 0, s * 0.8 + 0.002), M["tape"], parent=b, bevel=0.0)
    boxes.append(b)


def suitcase(name, loc=(0, 0, 0), parent=None, rot=(0, 0, 0)):
    """旅行かばん。原点は取っ手（握る所）。体は +Y 方向（指先の向き）にぶら下がる。幅は Z（親指の向き）。"""
    root = empty(name, loc, parent=parent, rot=rot)
    box(f"{name}_body", (0.14, 0.42, 0.50), (0, 0.25, 0), M["suitcase"], parent=root, bevel=0.02)
    box(f"{name}_handle", (0.03, 0.04, 0.14), (0, 0.02, 0), M["metal"], parent=root, bevel=0.005)
    return root


CASE_AT = (0.22, 0.42)
case_floor = suitcase("case_floor", (CASE_AT[0], CASE_AT[1], 0.48), rot=(-PI / 2, 0, PI / 2))   # 床に立てて置く
case_hand = suitcase("case_hand")

# ---- 人形 --------------------------------------------------------------------

me = kit.person("young_man", "me", colors={"top": (0.10, 0.22, 0.45), "bottom": (0.12, 0.12, 0.14)})
ob = kit.person("old_man", "shopkeeper", colors={"top": (0.18, 0.30, 0.22), "inner": (0.85, 0.82, 0.72)})
ME_AT, ME_FACE = (0.40, 0.20, 0), -0.3
OB_AT, OB_FACE = (1.45, 0.32, 0), PI + 0.3
kit.stand(me, ME_AT, ME_FACE)
kit.stand(ob, OB_AT, OB_FACE)
ME_HAND, OB_HAND = "R", "L"   # カメラ側（-Y）の手
ME_EYE = me.bone_world("head").z + (me.bone_world("head", tail=True).z - me.bone_world("head").z) * 0.35
OB_EYE = ob.bone_world("head").z + (ob.bone_world("head", tail=True).z - ob.bone_world("head").z) * 0.35
print(f"[scene] eye z: me {ME_EYE:.3f} / shopkeeper {OB_EYE:.3f}")

ob.hold(g_ob, OB_HAND)
me.hold(g_me, ME_HAND)
ob.hold(g_last, OB_HAND)
me.hold(g_end, ME_HAND)
ob.hold(case_hand, "R")

for o in (g_ob, g_me, g_last, g_end, *candies, ramune, note, micro, tansu, *boxes, case_floor, case_hand):
    kit.show(o, 1, False)
for o in goods:   # あとで隠すものは、はじめに「見せる」キーを打つ（最初のキーより前はそのキーの値になる）
    kit.show(o, 1, True)
me.show(1, True)
ob.show(1, True)

# ---- 光 ----------------------------------------------------------------------

key = light("key", "AREA", (2.6, -3.2, 3.4), 420, (1.0, 0.93, 0.85), size=3.0, target=(0.3, 0.6, 1.0))
fill = light("fill", "AREA", (-1.2, -3.0, 2.2), 180, (0.85, 0.9, 1.0), size=2.5, target=(-0.4, 1.0, 1.0))
sun = light("window_light", "AREA", (-2.0, -0.4, 1.6), 160, (1.0, 0.88, 0.65), size=1.2, target=(0.0, 0.4, 0.8))
pend = light("pendant", "POINT", (CX - 0.1, 0.3, 2.0), 70, (1.0, 0.75, 0.48), size=0.1)

# ---- 動き：1段落（ガムにあめ玉、ラムネにノート）----------------------------------------

for c in (me, ob):
    c.turn("spine", 1)
    c.turn("neck", 1)
    c.blinks(1, F(DURATION))
ob.expr(1, smile=0.8)
me.expr(1, smile=0.3)

HAND_OVER = (CX - 0.14, 0.20, TOP + 0.14)


def give(t, ob_obj, me_obj, put_after=None):
    """店主が手の物を差し出し、私が受け取る。t は差し出しはじめ。受け取った時刻を返す。"""
    kit.show(ob_obj, F(t), True)
    ob.reach(OB_HAND, F(t + 0.7), world=HAND_OVER, fingers=(1, 0, 0), thumb=(0, 0, 1))
    ob.turn("spine", F(t + 0.7), pitch=0.2)
    me.reach(ME_HAND, F(t + 1.1), world=(HAND_OVER[0] - 0.1, HAND_OVER[1], HAND_OVER[2]),
             fingers=(1, 0, 0), thumb=(0, 0, 1))
    swap = t + 1.3
    kit.show(ob_obj, F(swap), False)
    if me_obj is not None:
        kit.show(me_obj, F(swap), True)
    ob.hang(OB_HAND, F(swap + 0.6))
    ob.turn("spine", F(swap + 0.6))
    me.reach(ME_HAND, F(swap + 0.7), local=(0.28, -0.12, ME_EYE - 0.55), fingers=(1, 0, 0.3), thumb=(0, 0, 1))
    return swap


t1 = S[1]["start"]
sw1 = give(t1 - 0.6, g_ob, g_me)
for k, c_ in enumerate(candies):
    pop(c_, sw1 + 0.3 + 0.3 * k)
me.turn("neck", F(sw1 + 0.4), pitch=0.3)
me.expr(F(sw1 + 0.5), smile=0.8)

t2 = S[2]["start"]
pop(ramune, t2 + 0.2)
pop(note, t2 + 1.0)
me.turn("neck", F(t2 + 0.2), pitch=0.3, yaw=-0.1)
me.turn("neck", F(S[2]["end"]), pitch=0.15)

# ---- 動き：2段落（電子レンジ → たんす → 出ていく）-----------------------------------------

t3 = S[3]["start"]
for c_ in (*candies, ramune, note):
    kit.show(c_, F(t3), False)
kit.show(g_me, F(t3), False)
me.hang(ME_HAND, F(t3))
me.turn("neck", F(t3))
me.expr(F(t3), smile=0.3)
sw3 = give(t3 + 0.2, g_ob, g_me)
# 店主が奥（+Y）へふり向き、両手で電子レンジを置く
T_MICRO = sw3 + 1.0
ob.face(F(T_MICRO - 0.6), PI / 2 + 0.6)
ob.face(F(T_MICRO), OB_FACE)
pop(micro, T_MICRO, dur=0.35)
ob.reach("L", F(T_MICRO + 0.4), world=(CX - 0.05, -0.18, TOP + 0.2), fingers=(1, 0, -0.4), thumb=(0, 0, 1))
ob.reach("R", F(T_MICRO + 0.4), world=(CX - 0.05, 0.34, TOP + 0.2), fingers=(1, 0, -0.4), thumb=(0, 0, 1))
ob.turn("spine", F(T_MICRO + 0.4), pitch=0.15)
ob.expr(F(T_MICRO + 0.3), smile=1.0)
me.expr(F(T_MICRO + 0.3), smile=0.0, surprise=1.0, open=0.5)
me.turn("spine", F(T_MICRO + 0.4), pitch=-0.12)
ob.hang("L", F(S[3]["end"]))
ob.hang("R", F(S[3]["end"]))
ob.turn("spine", F(S[3]["end"]))

# 次の日：服の色を変え、電子レンジの代わりにたんす
t4 = S[4]["start"]
top_mats = [m for o in me.meshes for m in o.data.materials if m and m.name.split(".")[0] == "top"]


def dress(t, color):
    for m in top_mats:
        sock = m.node_tree.nodes.get("Principled BSDF").inputs["Base Color"]
        sock.default_value = (*color, 1)
        sock.keyframe_insert("default_value", frame=F(t))


dress(0, (0.10, 0.22, 0.45))
dress(t4, (0.50, 0.12, 0.10))
kit.show(micro, F(t4), False)
kit.show(g_me, F(t4), False)
me.hang(ME_HAND, F(t4))
me.expr(F(t4), ease=2, surprise=0.0, open=0.0, smile=0.2)
me.turn("spine", F(t4))
pop(tansu, t4 + 0.4, dur=0.35)
me.turn("neck", F(t4 + 0.6), yaw=0.55)   # たんすのほうを見る
me.turn("neck", F(S[4]["end"]), yaw=0.45)
me.expr(F(t4 + 0.7), smile=0.0, surprise=1.0, open=0.6)
me.turn("spine", F(t4 + 0.8), pitch=-0.15)
ob.expr(F(t4 + 0.6), smile=1.0)

# 怖くなって出ていく
t5 = S[5]["start"]
me.expr(F(t5 + 0.2), surprise=0.4, open=0.2, sad=0.8)
me.turn("spine", F(t5 + 0.2))
me.turn("neck", F(t5 + 0.4))
kit.walk(me, F, t5 + 0.8, t5 + 2.6, (-0.9, -1.7))
me.show(F(t5 + 3.2), False)
ob.expr(F(t5 + 1.5), smile=0.0, sad=0.5)
ob.turn("neck", F(t5 + 1.0), yaw=-0.3)
ob.turn("neck", F(S[5]["end"]))

# ---- 動き：3段落（ひと月後 → 店を渡して出ていく → 翌朝）------------------------------------

t6 = S[6]["start"]
for o in (*goods, tansu):
    kit.show(o, F(t6), False)
for o in (*boxes, case_floor):
    kit.show(o, F(t6), True)
dress(t6, (0.30, 0.32, 0.36))
OB_PACK = (0.55, 0.65)
ob.jump(F(t6), xy=OB_PACK, facing=PI / 2 + 0.2)        # 棚のほうを向いて片づけ
ob.expr(F(t6), sad=0.0, smile=0.2)
ob.turn("spine", F(t6 + 0.5), pitch=0.25)
ob.turn("neck", F(t6 + 0.5), pitch=0.2)
# 私が左の入り口からのぞく
ME_PEEK = (-1.35, -0.75)
me.jump(F(t6 + 0.8), xy=ME_PEEK, facing=0.35)
me.show(F(t6 + 0.8), True)
for side in ("L", "R"):
    me.hang(side, F(t6 + 0.8))
me.expr(F(t6 + 0.8), ease=1, sad=0.0, surprise=0.0, open=0.0, smile=0.0)
me.turn("spine", F(t6 + 1.3), roll=-0.18, pitch=0.1)
me.turn("neck", F(t6 + 1.3), roll=-0.15)

# 気づいて、にっこり、ガムを差し出す
t7 = S[7]["start"]
ob.turn("spine", F(t7))
ob.turn("neck", F(t7))
ob.face(F(t7 + 0.5), PI + 0.75)           # 私のほうへ
ob.expr(F(t7 + 0.6), smile=1.0)
kit.show(g_last, F(t7 + 0.8), True)
ob.reach(OB_HAND, F(t7 + 1.6), local=(0.42, 0.20, OB_EYE - 0.50), fingers=(1, 0, 0), thumb=(0, 0, 1))
me.turn("spine", F(t7 + 0.6))
me.turn("neck", F(t7 + 0.6))

t8 = S[8]["start"]
ob.talk(F(t8 + 0.05), F(S[8]["end"] - 0.1))
me.expr(F(t8 + 0.6), surprise=1.0, open=0.6)
me.turn("spine", F(t8 + 0.6), pitch=-0.1)

# 旅行かばんを持って出ていく（私の横を通って入り口へ）
t9 = S[9]["start"]
kit.show(g_last, F(t9 + 0.1), False)
ob.hang(OB_HAND, F(t9 + 0.3))
ob.turn("spine", F(t9 + 0.5), pitch=0.45)
ob.reach("R", F(t9 + 0.5), world=(CASE_AT[0], CASE_AT[1], 0.62), fingers=(0.1, 0, -1), thumb=(1, 0, 0))
kit.show(case_floor, F(t9 + 0.6), False)
kit.show(case_hand, F(t9 + 0.6), True)
ob.turn("spine", F(t9 + 0.9))
ob.hang("R", F(t9 + 0.9))
kit.walk(ob, F, t9 + 1.0, t9 + 3.2, (-0.7, -2.1), free_arms=("L",))
ob.show(F(S[9]["end"] + 0.3), False)
me.face(F(t9 + 2.0), -PI / 2 - 0.3)        # 店主を目で追う
me.expr(F(t9 + 1.0), surprise=0.3, open=0.0)

# 翌朝：カウンターの中に私。ガムを持って首をかしげる
t10 = S[10]["start"]
me.jump(F(t10), xy=(OB_AT[0], OB_AT[1]), facing=OB_FACE)
dress(t10, (0.18, 0.30, 0.22))            # 店主の服の色
for o in boxes:
    kit.show(o, F(t10), False)
for o in goods:
    kit.show(o, F(t10), True)
kit.show(g_end, F(t10), True)
me.expr(F(t10), ease=1, surprise=0.0, open=0.0, sad=0.4)
me.reach(ME_HAND, F(t10), local=(0.32, -0.04, ME_EYE - 0.42), fingers=(1, 0, 0.2), thumb=(0, 0, 1))
me.hang("L", F(t10))
me.turn("spine", F(t10))
me.turn("neck", F(t10 + 0.8), pitch=0.25, roll=0.2)
me.turn("neck", F(t10 + 2.4), pitch=0.15, roll=-0.2)
me.turn("neck", F(t10 + 4.0), pitch=0.2, roll=0.25)
me.expr(F(S[10]["end"] - 0.5), sad=0.6, blink=0.3)

# ---- カメラ ------------------------------------------------------------------

target = empty("cam_target", (0, 0, 1.0))
cam_data = bpy.data.cameras.new("cam")
cam_data.lens = 32
cam_data.dof.use_dof = True
cam_data.dof.focus_object = target
cam_data.dof.aperture_fstop = 4.0
cam = bpy.data.objects.new("cam", cam_data)
kit.col().objects.link(cam)
scene.camera = cam
tc = cam.constraints.new("TRACK_TO")
tc.target = target
tc.track_axis = "TRACK_NEGATIVE_Z"
tc.up_axis = "UP_Y"

SHOTS = {
    "wide":      ((2.4, -4.6, 2.7), (-0.2, 0.9, 1.15)),
    "wide_in":   ((1.9, -3.7, 2.2), (0.3, 0.6, 1.1)),
    "counter":   ((0.95, -2.0, 1.5), (0.95, 0.3, 1.05)),
    "candy":     ((0.70, -0.75, 1.40), (0.88, 0.15, 0.92)),
    "me_face":   ((1.25, -0.95, 1.5), (0.55, 0.2, ME_EYE - 0.44)),
    "micro":     ((0.35, -1.35, 1.45), (0.95, 0.2, 1.05)),
    "tansu":     ((1.3, -1.8, 1.3), (0.2, 0.45, ME_EYE - 0.62)),
    "pack":      ((1.3, -3.6, 1.9), (-0.45, 0.15, 1.0)),
    "peek":      ((0.9, -3.0, 1.65), (-0.45, 0.0, ME_EYE - 0.6)),
    "ob_face":   ((-0.25, -1.0, 1.45), (0.55, 0.65, OB_EYE - 0.42)),
    "leave":     ((1.6, -3.4, 2.0), (-0.5, -0.8, 1.0)),
    "end":       ((0.55, -0.75, 1.55), (1.40, 0.30, ME_EYE - 0.40)),
}
CUT = "cut"
CUTS = [
    (0.0, "wide"), (S[0]["end"], "wide_in"),
    (S[1]["start"], "counter", CUT), (S[1]["start"] + 1.0, "counter"),
    (S[1]["start"] + 1.6, "candy"), (S[2]["end"], "candy"),
    (S[3]["start"], "counter", CUT), (S[3]["start"] + 1.8, "counter"),
    (S[3]["start"] + 2.4, "micro"), (S[3]["end"], "micro"),
    (S[4]["start"], "tansu", CUT), (S[4]["end"], "tansu"),
    (S[5]["start"], "wide_in", CUT), (S[5]["end"], "wide"),
    (S[6]["start"], "pack", CUT), (S[6]["start"] + 1.0, "pack"), (S[7]["start"], "peek"),
    (S[7]["start"] + 0.5, "peek"), (S[7]["start"] + 1.2, "ob_face"), (S[8]["end"], "ob_face"),
    (S[9]["start"] + 0.2, "leave", CUT), (S[9]["end"], "leave"),
    (S[10]["start"], "end", CUT), (DURATION, "end"),
]


def cam_key(frame, loc, tgt):
    cam.location = loc
    cam.keyframe_insert("location", frame=frame)
    target.location = tgt
    target.keyframe_insert("location", frame=frame)


interp("BEZIER")
prev = None
for t, name, *cut in CUTS:
    if cut and prev:
        cam_key(F(t) - 1, *SHOTS[prev])
    cam_key(F(t), *SHOTS[name])
    prev = name

for m in top_mats:   # 服の色はパッと変える
    kit.make_constant(m.node_tree)

kit.render(args, scene, F)
