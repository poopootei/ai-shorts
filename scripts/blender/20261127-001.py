"""「長生きの秘訣」（20261127-001）の 3D の舞台。Blender の中で動かす（scripts/render_3d.py から）。

場所は2つ。縁側（障子の前。老人 old_man が湯のみを持って座り、記者の私 young_woman が隣でメモ）と、
x = OX に記者の机（モニターに見出し、電話）。カメラを切り替えて行き来する。
1段落：縁側で取材。老人がお茶をすすり、「秘訣は嘘」と答える。
2段落：机で見出しを書く → 役所に電話して驚く → 老人に電話。老人が受話器で笑う。
3段落：見出しに赤い×（書き直し）→ もう一度電話。老人は考えて「明日の朝」と笑う。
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
scene = kit.setup_scene(args, DURATION, world_color=(0.05, 0.06, 0.08))
PI = math.pi
OX = 8.0   # 記者の机の場所（x）

M = {
    "ground": material("ground", (0.20, 0.24, 0.16), rough=1.0),
    "stone": material("stone", (0.42, 0.41, 0.38), rough=0.9),
    "engawa": wood("engawa", (0.30, 0.18, 0.08), (0.50, 0.32, 0.15), stretch=(16.0, 1.0, 1.0)),
    "post": wood("post", (0.22, 0.12, 0.05), (0.38, 0.23, 0.10), stretch=(1.0, 1.0, 14.0)),
    "shoji": material("shoji", (0.93, 0.91, 0.84), rough=0.9, emission=(1.0, 0.95, 0.85), strength=0.15),
    "shoji_frame": material("shoji_frame", (0.42, 0.28, 0.14), rough=0.6),
    "leaf": material("leaf", (0.10, 0.28, 0.10), rough=0.8),
    "cup": material("cup", (0.30, 0.42, 0.30), rough=0.3),
    "tea": material("tea", (0.45, 0.55, 0.15), rough=0.2),
    "phone": material("phone", (0.05, 0.05, 0.055), rough=0.3),
    "dial": material("dial", (0.85, 0.85, 0.82), rough=0.4),
    "note": material("note", (0.95, 0.94, 0.88), rough=0.8),
    "note_cover": material("note_cover", (0.15, 0.25, 0.45), rough=0.6),
    "pen": material("pen", (0.08, 0.08, 0.10), rough=0.4),
    "floor": wood("floor", (0.30, 0.28, 0.26), (0.42, 0.40, 0.37)),
    "wall": material("wall", (0.70, 0.72, 0.74), rough=0.95),
    "desk": wood("desk", (0.35, 0.24, 0.14), (0.55, 0.40, 0.25)),
    "chair": material("chair", (0.12, 0.12, 0.14), rough=0.6),
    "monitor": material("monitor", (0.06, 0.06, 0.07), rough=0.3),
    "screen": material("screen", (0.9, 0.92, 0.95), rough=0.5, emission=(0.92, 0.95, 1.0), strength=1.1),
    "ink": material("ink", (0.03, 0.03, 0.04), rough=0.8),
    "red": material("red", (0.85, 0.05, 0.05), rough=0.6, emission=(0.9, 0.05, 0.05), strength=0.6),
    "board": material("board", (0.55, 0.42, 0.28), rough=0.9),
    "paper": material("paper", (0.95, 0.93, 0.85), rough=0.8),
    "window": material("window", (0.05, 0.05, 0.05), emission=(0.75, 0.85, 1.0), strength=1.0),
    "frame": material("frame", (0.85, 0.85, 0.83), rough=0.5),
}

# ---- 縁側 --------------------------------------------------------------------

box("ground", (7.0, 6.0, 0.1), (0, -1.6, -0.05), M["ground"], bevel=0.0)
ENGAWA_TOP, ENGAWA_FRONT = 0.46, 0.245
box("engawa", (3.8, 0.95, ENGAWA_TOP), (0, 0.72, ENGAWA_TOP / 2), M["engawa"], bevel=0.01)
box("engawa_under", (3.7, 0.9, 0.3), (0, 0.74, 0.15), M["post"], bevel=0.0)
for x in (-1.85, 1.85):
    box(f"post_{x}", (0.12, 0.12, 2.5), (x, 0.3, 1.25), M["post"], bevel=0.005)
box("eaves", (4.4, 1.6, 0.1), (0, 0.55, 2.5), M["post"], bevel=0.01)
# 障子（縁側の奥）
SHOJI_Y = 1.22
box("shoji_wall", (3.8, 0.04, 2.0), (0, SHOJI_Y + 0.02, ENGAWA_TOP + 1.0), M["shoji"], bevel=0.0)
for k in range(5):
    x = -1.9 + 0.95 * k
    box(f"shoji_v{k}", (0.05, 0.05, 2.0), (x, SHOJI_Y - 0.01, ENGAWA_TOP + 1.0), M["shoji_frame"], bevel=0.0)
for k in range(1, 4):
    for j in range(4):
        x = -1.9 + 0.95 * j + 0.95 * k / 4
        box(f"shoji_g{j}{k}", (0.012, 0.02, 2.0), (x, SHOJI_Y - 0.005, ENGAWA_TOP + 1.0), M["shoji_frame"], bevel=0.0)
for k in range(9):
    z = ENGAWA_TOP + 0.22 * k + 0.02
    box(f"shoji_h{k}", (3.8, 0.02, 0.012), (0, SHOJI_Y - 0.005, z), M["shoji_frame"], bevel=0.0)
# 踏み石と植え込み
for k, (x, y) in enumerate([(0.3, -0.05), (-0.55, -0.05), (0.2, -0.75), (-0.4, -1.3)]):
    ball(f"stone_{k}", 0.28, (x, y, 0.0), M["stone"], scale=(1.0, 0.8, 0.18))
for k, (x, y, r) in enumerate([(-2.3, -0.2, 0.55), (2.4, -0.1, 0.6), (2.0, -0.8, 0.4), (-2.0, -1.1, 0.45)]):
    ball(f"bush_{k}", r, (x, y, r * 0.6), M["leaf"], scale=(1.0, 1.0, 0.8))

# 黒電話（老人の左、縁側の上）
PHONE_A = (0.95, 0.55, ENGAWA_TOP)


def phone_set(name, loc, rot_z=0.0):
    """黒電話。本体と、受話器（台に置いたもの）。受話器の root を返す。"""
    root = empty(name, loc, rot=(0, 0, rot_z))
    box(f"{name}_base", (0.2, 0.22, 0.08), (0, 0, 0.04), M["phone"], parent=root, bevel=0.02)
    rod(f"{name}_dial", 0.05, 0.01, (0, -0.06, 0.085), M["dial"], parent=root, rot=(0.5, 0, 0))
    h = empty(f"{name}_rest", (0, 0.03, 0.105), parent=root, rot=(0, PI / 2, 0))
    handset_parts(f"{name}_h", h)
    return h


def handset_parts(name, root):
    """受話器。原点が真ん中（握る所）、長い向きが +Z（握る軸）。"""
    rod(f"{name}_grip", 0.016, 0.16, (0, 0, 0), M["phone"], parent=root)
    for s in (-1, 1):
        ball(f"{name}_end{s}", 0.03, (0, 0, s * 0.085), M["phone"], parent=root, scale=(1.0, 1.0, 0.7))


rest_a = phone_set("phone_a", PHONE_A, rot_z=-0.3)
hand_a = empty("handset_a")
handset_parts("handset_a", hand_a)

# ---- 記者の机 --------------------------------------------------------------------

box("o_floor", (5.0, 5.0, 0.1), (OX, -0.3, -0.05), M["floor"], bevel=0.0)
box("o_wall_back", (5.0, 0.1, 3.0), (OX, -2.0, 1.5), M["wall"], bevel=0.0)      # 私の後ろ（机の側から写す）
box("o_wall_side", (0.1, 4.0, 3.0), (OX - 2.0, -0.3, 1.5), M["wall"], bevel=0.0)
box("o_window_frame", (1.4, 0.06, 1.1), (OX + 0.9, -1.94, 1.65), M["frame"], bevel=0.01)
box("o_window", (1.3, 0.06, 1.0), (OX + 0.9, -1.92, 1.65), M["window"], bevel=0.0)
box("o_board", (1.1, 0.04, 0.75), (OX - 0.8, -1.93, 1.55), M["board"], bevel=0.01)
for k, (dx, dz) in enumerate([(-0.25, 0.15), (0.15, 0.2), (-0.1, -0.15), (0.3, -0.12)]):
    box(f"o_paper_{k}", (0.22, 0.01, 0.28), (OX - 0.8 + dx, -1.905, 1.55 + dz), M["paper"], bevel=0.0,
        rot=(0, 0.08 * (k - 1.5), 0))
DESK_Y, DESK_TOP = 0.78, 0.72
kit.table("desk", (OX, DESK_Y), (1.3, 0.65), DESK_TOP, M["desk"])
kit.chair("o_chair", (OX, 0.2, 0), PI / 2, M["chair"])
# モニター（私の左前）と見出し
MON = (OX - 0.28, DESK_Y + 0.12)
box("mon_stand", (0.06, 0.06, 0.14), (MON[0], MON[1] + 0.03, DESK_TOP + 0.07), M["monitor"], bevel=0.005)
box("mon_body", (0.58, 0.04, 0.36), (MON[0], MON[1], DESK_TOP + 0.32), M["monitor"], bevel=0.01)
box("mon_screen", (0.54, 0.005, 0.32), (MON[0], MON[1] - 0.022, DESK_TOP + 0.32), M["screen"], bevel=0.0)
SCR_Y = MON[1] - 0.027
head1 = kit.text("head_1", "百十歳の秘訣", 0.055, (MON[0], SCR_Y, DESK_TOP + 0.39), M["ink"], rot=(PI / 2, 0, 0))
head2 = kit.text("head_2", "毎朝ひとつの嘘", 0.055, (MON[0], SCR_Y, DESK_TOP + 0.30), M["ink"], rot=(PI / 2, 0, 0))
lines = [box(f"line_{k}", (0.44, 0.002, 0.012), (MON[0], SCR_Y, DESK_TOP + 0.23 - 0.04 * k), M["ink"], bevel=0.0)
         for k in range(2)]
cross = empty("cross", (MON[0], SCR_Y - 0.004, DESK_TOP + 0.33))
for s in (-1, 1):
    box(f"cross_{s}", (0.5, 0.004, 0.03), (0, 0, 0), M["red"], parent=cross, bevel=0.0, rot=(0, s * 0.55, 0))
# 机の電話（私の右前）
rest_b = phone_set("phone_b", (OX + 0.42, DESK_Y - 0.05, DESK_TOP), rot_z=0.2)
hand_b = empty("handset_b")
handset_parts("handset_b", hand_b)

# ---- 人形 --------------------------------------------------------------------

om = kit.person("old_man", "old", colors={"top": (0.25, 0.20, 0.14), "inner": (0.80, 0.78, 0.70)})
me = kit.person("young_woman", "me", colors={"top": (0.55, 0.20, 0.18), "bottom": (0.12, 0.12, 0.16)})
OM_AT, OM_FACE = (0.30, 0.47, 0), -PI / 2 - 0.25
ME_AT, ME_FACE = (-0.55, 0.50, 0), -PI / 2 + 0.55
kit.seat(om, OM_AT, OM_FACE)
kit.seat(me, ME_AT, ME_FACE)
OM_EYE = om.bone_world("head").z + (om.bone_world("head", tail=True).z - om.bone_world("head").z) * 0.35
ME_EYE = me.bone_world("head").z + (me.bone_world("head", tail=True).z - me.bone_world("head").z) * 0.35
print(f"[scene] eye z: old {OM_EYE:.3f} / me {ME_EYE:.3f}")


def lz(c, z):
    """世界の高さ → 人形の向き基準の高さ（座ると置き場所の原点が床より下がるため）。"""
    return z + c.dims["drop"]


# 湯のみ（老人の右手）とメモ帳（私のひざ）
cup = empty("cup")
rod("cup_body", 0.035, 0.07, (0, 0, 0.0), M["cup"], parent=cup)
rod("cup_tea", 0.031, 0.002, (0, 0, 0.033), M["tea"], parent=cup)
om.hold(cup, "R")
note = empty("note", me.local((0.30, 0.0, lz(me, 0.66))), rot=(0.5, 0, ME_FACE + PI / 2))
box("note_paper", (0.14, 0.2, 0.01), (0, 0, 0), M["note"], parent=note, bevel=0.002)
box("note_cover", (0.145, 0.205, 0.004), (0, 0, -0.007), M["note_cover"], parent=note, bevel=0.0)
pen = empty("pen")
rod("pen_body", 0.006, 0.13, (0, 0, 0), M["pen"], parent=pen)
me.hold(pen, "R")
om.hold(hand_a, "L")
me.hold(hand_b, "R")

for o in (hand_a, hand_b, cross):
    kit.show(o, 1, False)
for o in (cup, note, pen, rest_a, rest_b, *[c for c in (head1, head2)], *lines):
    kit.show(o, 1, True)
me.show(1, True)
om.show(1, True)

# ---- 光 ----------------------------------------------------------------------

light("sun", "SUN", (2, -3, 5), 3.2, (1.0, 0.92, 0.80), target=(0, 0.5, 0.5))
light("v_fill", "AREA", (-1.5, -2.8, 2.0), 160, (0.80, 0.88, 1.0), size=3.0, target=(0, 0.6, 1.0))
light("o_key", "AREA", (OX + 1.2, 1.8, 2.6), 260, (0.95, 0.97, 1.0), size=2.5, target=(OX, 0.3, 1.0))
light("o_fill", "AREA", (OX - 1.4, 1.5, 2.0), 120, (0.90, 0.92, 1.0), size=2.0, target=(OX, 0.2, 1.0))
light("o_win", "AREA", (OX + 0.9, -1.85, 1.65), 60, (0.75, 0.85, 1.0), size=1.2, target=(OX, 0.4, 1.0))

# ---- 動き：1段落（縁側で取材）------------------------------------------------------

for c in (me, om):
    c.turn("spine", 1)
    c.turn("neck", 1)
    c.blinks(1, F(DURATION))
om.expr(1, smile=0.9)
me.expr(1, smile=0.4)


def cup_at(t, fwd, z, kind="BEZIER"):
    om.reach("R", F(t), local=(fwd, -0.06, lz(om, z)), fingers=(0, 1, 0), thumb=(0, 0, 1), kind=kind)


cup_at(1, 0.30, 0.86)
me.reach("R", 1, local=(0.30, -0.03, lz(me, 0.70)), fingers=(1, 0.3, -0.2), thumb=(0, 0, 1))
me.turn("neck", 1, yaw=-0.25, pitch=0.1)

# 背筋がまっすぐ（胸を張る）
t1 = S[1]["start"]
om.turn("spine", F(t1 + 0.3), pitch=-0.12)
om.turn("neck", F(t1 + 0.3), pitch=-0.08)

# お茶をすする
t2 = S[2]["start"]
cup_at(t2 + 0.5, 0.22, OM_EYE - 0.17)
om.turn("neck", F(t2 + 0.5), pitch=0.05)
om.expr(F(t2 + 0.5), blink=0.8, smile=0.6)
cup_at(t2 + 2.0, 0.22, OM_EYE - 0.17)
cup_at(t2 + 2.8, 0.30, 0.86)
om.expr(F(t2 + 2.8), blink=0.0, smile=1.0)
om.turn("spine", F(t2 + 2.8))
om.turn("neck", F(t2 + 2.8), yaw=-0.25)    # 私のほうを向いて答える

# 答える（口パク）、私はメモを取る
t3 = S[3]["start"]
om.talk(F(t3 + 0.05), F(S[3]["end"] - 0.1))
om.turn("neck", F(S[3]["end"]), yaw=-0.25, pitch=-0.05)
for k in range(5):
    tt = t3 + 0.3 + 0.6 * k
    me.reach("R", F(tt), local=(0.30, -0.03 + 0.03 * (k % 2), lz(me, 0.70)), fingers=(1, 0.3, -0.2), thumb=(0, 0, 1))
me.turn("neck", F(t3 + 0.3), pitch=0.3, yaw=-0.05)
me.expr(F(S[3]["end"] - 0.4), smile=1.0)

# ---- 動き：2段落（机へ。見出し → 役所に電話 → 老人に電話）-------------------------------------

t4 = S[4]["start"]
me.jump(F(t4), xy=(OX, 0.22), facing=PI / 2)
kit.show(note, F(t4), False)
me.turn("neck", F(t4))
me.turn("neck", F(t4 + 0.4), pitch=0.15, yaw=0.25)     # モニターを見る
me.expr(F(t4), ease=2, smile=0.6)
# キーを打つ（両手を机の上で小さく動かす）
KB = (OX - 0.05, DESK_Y - 0.18, DESK_TOP + 0.05)
for k in range(6):
    tt = t4 + 0.3 + 0.5 * k
    for side, dx in (("L", -0.12), ("R", 0.12)):
        me.reach(side, F(tt), world=(KB[0] + dx, KB[1] + 0.02 * ((k + (side == "L")) % 2),
                                     KB[2] + 0.02 * ((k + (side == "R")) % 2)),
                 fingers=(1, 0, -0.3), thumb=(0, 0, 1))
box("keyboard", (0.42, 0.14, 0.02), (KB[0], KB[1] + 0.06, DESK_TOP + 0.01), M["monitor"], bevel=0.005)
# 見出しが出る
for o, tt in ((head1, t4 + 0.6), (head2, t4 + 1.4), (lines[0], t4 + 2.2), (lines[1], t4 + 2.6)):
    kit.show(o, F(t4), False)
    kit.show(o, F(tt), True)
me.expr(F(S[4]["end"] - 0.3), smile=1.0)

# 役所に電話
EAR = lambda c, side, z: (0.13, (0.17 if side == "L" else -0.17), lz(c, z - 0.08))   # noqa: E731  頭が大きいので外へ
t5 = S[5]["start"]
me.touch("L", F(t5 + 0.3), on=False)
me.reach("R", F(t5 + 0.4), world=(OX + 0.42, DESK_Y - 0.02, DESK_TOP + 0.13), fingers=(1, 0, -0.5), thumb=(0, 0, 1))
kit.show(rest_b, F(t5 + 0.5), False)
kit.show(hand_b, F(t5 + 0.5), True)
me.reach("R", F(t5 + 1.0), local=EAR(me, "R", ME_EYE - 0.03), fingers=(0, 1, 0.4), thumb=(0.3, 0, -1))
me.turn("neck", F(t5 + 1.0), roll=-0.15)
me.talk(F(t5 + 1.2), F(t5 + 2.0))
me.expr(F(S[5]["end"] - 1.0), smile=0.0, surprise=1.0, open=0.6)
me.turn("spine", F(S[5]["end"] - 1.0), pitch=-0.1)

# あわてて老人に電話（受話器は耳のまま）
t6 = S[6]["start"]
me.expr(F(t6 + 0.2), surprise=0.6, open=0.2, sad=0.6)
me.turn("spine", F(t6 + 0.2), pitch=0.15)
me.turn("neck", F(t6 + 0.2), roll=-0.15, pitch=0.1)
# 縁側：老人が受話器を取る（左手）
om.turn("neck", F(t6))
T_PICK = S[6]["end"] - 0.6
om.reach("L", F(T_PICK - 0.4), world=(PHONE_A[0] - 0.02, PHONE_A[1] + 0.03, ENGAWA_TOP + 0.16),
         fingers=(1, 0, -0.5), thumb=(0, 0, 1))
om.turn("spine", F(T_PICK - 0.4), yaw=0.25, pitch=0.1)
kit.show(rest_a, F(T_PICK), False)
kit.show(hand_a, F(T_PICK), True)
om.reach("L", F(T_PICK + 0.5), local=EAR(om, "L", OM_EYE - 0.03), fingers=(0, -1, 0.4), thumb=(0.3, 0, -1))
om.turn("spine", F(T_PICK + 0.5))

# 「それが今朝のぶんです」→ 笑う
t7 = S[7]["start"]
om.talk(F(t7 + 0.05), F(S[7]["end"] - 0.1))
om.expr(F(t7), smile=1.0)
t8 = S[8]["start"]
om.expr(F(t8 + 0.2), smile=1.0, blink=0.7, open=0.4)
for k in range(4):
    om.turn("neck", F(t8 + 0.3 + 0.4 * k), pitch=-0.15)
    om.turn("neck", F(t8 + 0.5 + 0.4 * k), pitch=0.05)
om.turn("neck", F(S[8]["end"]))
me.expr(F(t8 + 0.5), sad=0.4, surprise=0.0, open=0.0, angry=0.6)

# ---- 動き：3段落（書き直し → もう一度電話 → 「明日の朝」）----------------------------------------

t9 = S[9]["start"]
kit.show(cross, F(t9 + 0.4), True)
cross.scale = (0.001, 0.001, 0.001)
cross.keyframe_insert("scale", frame=F(t9 + 0.4))
cross.scale = (1, 1, 1)
cross.keyframe_insert("scale", frame=F(t9 + 0.7))
me.reach("R", F(t9 + 0.3), world=(OX + 0.42, DESK_Y - 0.02, DESK_TOP + 0.13), fingers=(1, 0, -0.5), thumb=(0, 0, 1))
kit.show(hand_b, F(t9 + 0.4), False)
kit.show(rest_b, F(t9 + 0.4), True)
kit.show(hand_a, F(t9 + 0.4), False)
kit.show(rest_a, F(t9 + 0.4), True)
om.touch("L", F(t9 + 0.6), on=False)
me.touch("R", F(t9 + 0.9), on=False)
me.turn("spine", F(t9 + 0.9), pitch=0.35)           # がっくり
me.turn("neck", F(t9 + 0.9), pitch=0.3)
me.expr(F(t9 + 0.9), angry=0.0, sad=1.0, blink=0.5)
cup_at(t9 + 0.6, 0.30, 0.86)

# では、本当は何歳なのか（首をかしげる）
t10 = S[10]["start"]
me.turn("spine", F(t10 + 0.3))
me.turn("neck", F(t10 + 0.5), roll=0.25, yaw=0.25)
me.expr(F(t10 + 0.3), sad=0.2, blink=0.0)

# もう一度電話。老人は考える
t11 = S[11]["start"]
me.reach("R", F(t11 + 0.2), world=(OX + 0.42, DESK_Y - 0.02, DESK_TOP + 0.13), fingers=(1, 0, -0.5), thumb=(0, 0, 1))
kit.show(rest_b, F(t11 + 0.3), False)
kit.show(hand_b, F(t11 + 0.3), True)
me.reach("R", F(t11 + 0.8), local=EAR(me, "R", ME_EYE - 0.03), fingers=(0, 1, 0.4), thumb=(0.3, 0, -1))
me.turn("neck", F(t11 + 0.8), roll=-0.15)
me.talk(F(t11 + 0.9), F(t11 + 1.6))
om.reach("L", F(t11 + 1.0), world=(PHONE_A[0] - 0.02, PHONE_A[1] + 0.03, ENGAWA_TOP + 0.16),
         fingers=(1, 0, -0.5), thumb=(0, 0, 1))
kit.show(rest_a, F(t11 + 1.2), False)
kit.show(hand_a, F(t11 + 1.2), True)
om.reach("L", F(t11 + 1.7), local=EAR(om, "L", OM_EYE - 0.03), fingers=(0, -1, 0.4), thumb=(0.3, 0, -1))
om.turn("neck", F(t11 + 2.2), pitch=-0.2, roll=0.2)    # 空を見上げて考える
om.expr(F(t11 + 2.2), smile=0.2, blink=0.0)

# 「明日の朝、お教えしますよ」
t12 = S[12]["start"]
om.turn("neck", F(t12 + 0.1))
om.talk(F(t12 + 0.1), F(S[12]["end"] - 0.1))
om.expr(F(t12 + 0.1), smile=1.0)
om.expr(F(S[12]["end"]), smile=1.0, blink=0.8)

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

OMX, OMY = OM_AT[0], OM_AT[1]
SHOTS = {
    "v_wide":   ((0.4, -3.6, 1.7), (-0.1, 0.5, 0.95)),
    "v_in":     ((0.2, -2.4, 1.35), (-0.1, 0.5, 0.95)),
    "om_face":  ((OMX - 0.05, OMY - 1.35, OM_EYE - 0.02), (OMX, OMY, OM_EYE - 0.40)),
    "om_sip":   ((OMX - 0.35, OMY - 1.0, OM_EYE - 0.05), (OMX, OMY, OM_EYE - 0.40)),
    "om_phone": ((OMX + 0.25, OMY - 1.25, OM_EYE), (OMX + 0.12, OMY, OM_EYE - 0.40)),
    "o_front":  ((OX + 0.75, 1.75, 1.35), (OX, 0.25, ME_EYE - 0.40)),
    "o_screen": ((OX - 0.55, 0.05, 1.2), (MON[0], MON[1], DESK_TOP + 0.30)),
    "o_face":   ((OX + 0.45, 1.25, ME_EYE - 0.05), (OX, 0.25, ME_EYE - 0.38)),
}
CUT = "cut"
CUTS = [
    (0.0, "v_wide"), (S[0]["end"], "v_in"),
    (S[1]["start"], "om_face", CUT), (S[2]["start"] - 0.1, "om_face"),
    (S[2]["start"], "om_sip", CUT), (S[2]["end"], "om_sip"),
    (S[3]["start"], "v_in", CUT), (S[3]["end"], "v_in"),
    (S[4]["start"], "o_front", CUT), (S[4]["start"] + 1.0, "o_front"),
    (S[4]["start"] + 1.4, "o_screen", CUT), (S[4]["end"], "o_screen"),
    (S[5]["start"], "o_front", CUT), (S[5]["end"] - 1.2, "o_front"), (S[5]["end"] - 0.6, "o_face"),
    (S[6]["start"] + 0.8, "o_face"),
    (S[6]["start"] + 0.9, "om_phone", CUT), (S[8]["end"], "om_phone"),
    (S[9]["start"], "o_screen", CUT), (S[9]["start"] + 1.4, "o_screen"),
    (S[9]["start"] + 1.5, "o_front", CUT), (S[10]["end"], "o_face"),
    (S[11]["start"] + 1.0, "o_face"),
    (S[11]["start"] + 1.1, "om_phone", CUT), (S[12]["start"], "om_phone"), (DURATION, "om_face"),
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

kit.render(args, scene, F)
