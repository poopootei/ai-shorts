"""「ため息の値段」（20261126-001）の 3D の舞台。Blender の中で動かす（scripts/render_3d.py から）。

断面の小さな店（床と壁2枚）。奥の壁に瓶の棚、右にカウンター。店番のおばあさん（old_woman）と私（young_woman）。
1段落：瓶を受け取り、ため息を吹きこむ（白いもやが瓶に入る）→ 百円玉が3枚。
2段落：服の色を変えて何日も通う → 棚に私の瓶が増える。誰が買うのかと聞き、おばあさんが笑う。
3段落：私が出ていき、店は夜に（時計が早回り）→ スーツの私が棚の前にいる → 瓶を取ると、名前と「3000円」の札。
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
scene = kit.setup_scene(args, DURATION, world_color=(0.02, 0.02, 0.03))
PI = math.pi

# ---- 材質 --------------------------------------------------------------------


def glass(name, tint=(0.75, 0.88, 0.85), alpha=0.32):
    """半透明のガラス（瓶）。"""
    m = material(name, tint, rough=0.08)
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Alpha"].default_value = alpha
    if hasattr(m, "surface_render_method"):
        m.surface_render_method = "BLENDED"
    else:
        m.blend_method = "BLEND"
    return m


M = {
    "floor": wood("floor", (0.16, 0.09, 0.04), (0.34, 0.20, 0.09)),
    "wall": material("wall", (0.62, 0.55, 0.44), rough=0.95),
    "wall_cut": material("wall_cut", (0.24, 0.21, 0.18), rough=0.9),
    "shelf": wood("shelf", (0.20, 0.11, 0.05), (0.40, 0.24, 0.11), stretch=(16.0, 1.0, 1.0)),
    "counter": wood("counter", (0.24, 0.13, 0.06), (0.46, 0.28, 0.13), stretch=(1.0, 14.0, 1.0)),
    "frame": material("frame", (0.88, 0.85, 0.78), rough=0.5),
    "window": material("window", (0.05, 0.05, 0.05), emission=(1.0, 0.82, 0.55), strength=1.2),
    "sign": material("sign", (0.10, 0.07, 0.04), rough=0.7),
    "sign_text": material("sign_text", (0.95, 0.90, 0.78), rough=0.6),
    "glass": glass("glass"),
    "mist": material("mist", (0.85, 0.95, 1.0), rough=1.0, emission=(0.75, 0.90, 1.0), strength=1.6),
    "cork": material("cork", (0.45, 0.30, 0.16), rough=0.9),
    "label": material("label", (0.93, 0.91, 0.84), rough=0.8),
    "ink": material("ink", (0.05, 0.04, 0.04), rough=0.8),
    "coin": material("coin", (0.70, 0.68, 0.62), rough=0.25),
    "clock": material("clock", (0.92, 0.90, 0.85), rough=0.5),
    "metal": material("metal", (0.06, 0.06, 0.06), rough=0.35),
    "shade": material("shade", (0.95, 0.85, 0.65), rough=0.6, emission=(1.0, 0.72, 0.42), strength=2.5),
    "register": material("register", (0.12, 0.20, 0.16), rough=0.5),
}
mist_glow = glass("mist_glass", tint=(0.80, 0.92, 1.0), alpha=0.55)
mg = mist_glow.node_tree.nodes.get("Principled BSDF")
mg.inputs["Emission Color"].default_value = (0.7, 0.88, 1.0, 1)
mg.inputs["Emission Strength"].default_value = 1.4

# ---- 部屋 --------------------------------------------------------------------

box("floor", (4.6, 4.6, 0.2), (0, 0, -0.1), M["floor"], bevel=0.0)
box("floor_cut", (4.62, 4.62, 0.12), (0, 0, -0.27), M["wall_cut"], bevel=0.0)
box("wall_back", (4.6, 0.2, 2.9), (0, 2.1, 1.45), M["wall"], bevel=0.0)
box("wall_left", (0.2, 4.8, 2.9), (-2.3, -0.1, 1.45), M["wall"], bevel=0.0)
box("wall_back_top", (4.62, 0.22, 0.04), (0, 2.1, 2.92), M["wall_cut"], bevel=0.0)
box("wall_left_top", (0.22, 4.82, 0.04), (-2.3, -0.1, 2.92), M["wall_cut"], bevel=0.0)
box("baseboard_b", (4.6, 0.03, 0.1), (0, 1.985, 0.05), M["frame"], bevel=0.0)
box("baseboard_l", (0.03, 4.6, 0.1), (-2.185, -0.1, 0.05), M["frame"], bevel=0.0)
# 左の壁の窓（昼は暖かい光、夜は暗い青）
box("window_frame", (0.06, 1.2, 1.3), (-2.19, -0.4, 1.6), M["frame"], bevel=0.01)
win = box("window", (0.06, 1.06, 1.16), (-2.17, -0.4, 1.6), M["window"], bevel=0.0)
box("window_bar", (0.07, 0.04, 1.16), (-2.16, -0.4, 1.6), M["frame"], bevel=0.0)

# 棚（奥の壁。左寄り）
# 棚の背板は壁の巾木より手前に置く（同じ面で重なると、棚の下に白い帯がちらつく。2026-11-26 のボツ）
SHELF_X0, SHELF_X1, SHELF_Y = -1.95, 0.15, 1.76
SHELF_Z = (0.55, 0.95, 1.35, 1.75)
SHELF_D = 0.32
sx = (SHELF_X0 + SHELF_X1) / 2
sw = SHELF_X1 - SHELF_X0
for i, z in enumerate(SHELF_Z):
    box(f"shelf_{i}", (sw, SHELF_D, 0.03), (sx, SHELF_Y, z), M["shelf"], bevel=0.004)
for i, x in enumerate((SHELF_X0, sx, SHELF_X1)):
    box(f"shelf_side_{i}", (0.03, SHELF_D, 1.95), (x, SHELF_Y, 0.975), M["shelf"], bevel=0.004)
box("shelf_back", (sw, 0.02, 1.95), (sx, SHELF_Y + SHELF_D / 2, 0.975), M["shelf"], bevel=0.0)

# 看板「ため息 買い取ります」（棚の上の壁）
box("sign", (1.5, 0.04, 0.34), (sx, 1.99, 2.3), M["sign"], bevel=0.01)
kit.text("sign_text", "ため息　買い取ります", 0.17, (sx, 1.965, 2.3), M["sign_text"], rot=(PI / 2, 0, 0))

# カウンター（右。奥行きが Y）
CX, CY, CTOP = 1.05, 0.45, 0.95
box("counter", (0.5, 1.4, CTOP), (CX, CY, CTOP / 2), M["counter"], bevel=0.01)
box("counter_top", (0.58, 1.48, 0.04), (CX, CY, CTOP + 0.02), M["shelf"], bevel=0.006)
box("register", (0.26, 0.24, 0.16), (CX + 0.05, CY + 0.5, CTOP + 0.12), M["register"], bevel=0.02)
TOP = CTOP + 0.04

# 吊りランプ（カウンターの上）
rod("lamp_cord", 0.006, 0.7, (CX - 0.1, 0.3, 2.55), M["metal"])
kit.cone("lamp_shade", 0.24, 0.05, 0.2, (CX - 0.1, 0.3, 2.12), M["shade"])

# 時計（カウンターの奥の壁）
CLOCK = (CX, 1.985, 2.05)
rod("clock_rim", 0.2, 0.04, CLOCK, M["metal"], rot=(PI / 2, 0, 0))
rod("clock_face", 0.18, 0.045, (CLOCK[0], CLOCK[1] - 0.003, CLOCK[2]), M["clock"], rot=(PI / 2, 0, 0))
hand_h = empty("clock_hour", (CLOCK[0], CLOCK[1] - 0.03, CLOCK[2]))
hand_m = empty("clock_min", (CLOCK[0], CLOCK[1] - 0.035, CLOCK[2]))
box("hour_hand", (0.016, 0.006, 0.10), (0, 0, 0.045), M["metal"], parent=hand_h, bevel=0.0)
box("min_hand", (0.010, 0.006, 0.15), (0, 0, 0.07), M["metal"], parent=hand_m, bevel=0.0)

# ---- 瓶 ----------------------------------------------------------------------

BOTTLE_H, BOTTLE_R = 0.15, 0.04


def bottle(name, loc=(0, 0, 0), parent=None, mist=0.0, cork=True, label=""):
    """瓶。原点は瓶の真ん中（持つところ）、縦が +Z。mist はもやの量（0〜1）。"""
    root = empty(name, loc, parent=parent)
    rod(f"{name}_body", BOTTLE_R, BOTTLE_H * 0.72, (0, 0, -BOTTLE_H * 0.14), M["glass"], parent=root)
    rod(f"{name}_neck", BOTTLE_R * 0.45, BOTTLE_H * 0.28, (0, 0, BOTTLE_H * 0.36), M["glass"], parent=root)
    c = rod(f"{name}_cork", BOTTLE_R * 0.5, 0.025, (0, 0, BOTTLE_H * 0.5 + 0.005), M["cork"], parent=root) if cork else None
    m = ball(f"{name}_mist", BOTTLE_R * 0.8, (0, 0, -BOTTLE_H * 0.14), M["mist"], parent=root,
             scale=(1, 1, 1.3))
    m.scale = (mist, mist, mist * 1.3) if mist > 0 else (0.001, 0.001, 0.001)
    if label:
        rod(f"{name}_label", BOTTLE_R + 0.002, 0.045, (0, 0, -BOTTLE_H * 0.14), M["label"], parent=root)
    return root, m, c


# ほかの人の瓶（はじめから棚にある）
others = []
SLOTS = [x for x in [SHELF_X0 + 0.12 + 0.14 * k for k in range(15)] if abs(x - sx) > 0.05]
for zi, z in enumerate(SHELF_Z[:3]):
    for k, x in enumerate(SLOTS):
        if zi == 1:            # 2段目は私の瓶の段（左の6本分を空けておく）
            if k < 6:
                continue
        if (k * 7 + zi * 3) % 5 == 0:   # ところどころ空ける
            continue
        o, _, _ = bottle(f"other_{zi}_{k}", (x, SHELF_Y - 0.02, z + 0.015 + BOTTLE_H / 2),
                         mist=0.55 + 0.35 * ((k * 13 + zi * 7) % 5) / 4)
        others.append(o)

# 私の瓶：2段目の左から6本。日ごとに増える
MINE_Z = SHELF_Z[1] + 0.015 + BOTTLE_H / 2
mine = []
for k in range(6):
    o, _, _ = bottle(f"mine_{k}", (SLOTS[k], SHELF_Y - 0.03, MINE_Z), mist=0.9, label="mine")
    mine.append(o)
PICK = 2   # 最後に手に取る瓶

# ---- 人形 --------------------------------------------------------------------

me = kit.person("young_woman", "me", colors={"top": (0.08, 0.16, 0.40)})
ob = kit.person("old_woman", "shopkeeper", colors={"top": (0.30, 0.12, 0.10)})
ME_AT, ME_FACE = (0.40, 0.20, 0), -0.3
OB_AT, OB_FACE = (1.45, 0.32, 0), PI + 0.3
kit.stand(me, ME_AT, ME_FACE)
kit.stand(ob, OB_AT, OB_FACE)
# カメラ側（-Y）の手：私は +X 向きなので右手、おばあさんは -X 向きなので左手
ME_HAND, OB_HAND = "R", "L"
# 顔（目）の高さ。人形を作り直すと変わるので、骨から読む（カメラの狙いは顔が字幕より上に来るように、ここから下げる）
ME_EYE = me.bone_world("head").z + (me.bone_world("head", tail=True).z - me.bone_world("head").z) * 0.35
OB_EYE = ob.bone_world("head").z + (ob.bone_world("head", tail=True).z - ob.bone_world("head").z) * 0.35
print(f"[scene] eye z: me {ME_EYE:.3f} / shopkeeper {OB_EYE:.3f} / head bone me "
      f"{me.bone_world('head').z:.3f}..{me.bone_world('head', tail=True).z:.3f}")

# 渡す瓶（おばあさんの手）→ 受け取った瓶（私の手）→ カウンターに置いた瓶
b_give, _, give_cork = bottle("b_give", cork=False)
ob.hold(b_give, OB_HAND)
b_mine, b_mine_mist, b_mine_cork = bottle("b_mine")
me.hold(b_mine, ME_HAND)
b_put, _, _ = bottle("b_put", (CX - 0.16, 0.25, TOP + BOTTLE_H / 2), mist=0.9)
coins = [rod(f"coin_{k}", 0.013, 0.003, (CX - 0.17 + 0.035 * k, 0.02 + 0.01 * k, TOP + 0.0015), M["coin"])
         for k in range(3)]
# 最後に手に取る瓶（名前と値札つき）
b_last, _, _ = bottle("b_last", mist=0.9)
rod("b_last_label", BOTTLE_R + 0.002, 0.045, (0, 0, -BOTTLE_H * 0.02), M["label"], parent=b_last)
_, _, thumb_axis = me.targets[("aim", ME_HAND)]
me.hold(b_last, ME_HAND, offset=tuple(thumb_axis * 0.07))   # 瓶の下のほうを持つ（名前の帯が手の上に出る）
kit.text("b_last_name", "ゆい", 0.028, (0, BOTTLE_R + 0.004, -BOTTLE_H * 0.02), M["ink"],
         rot=(PI / 2, 0, PI), parent=b_last)
tag = empty("b_last_tag", (0.0, BOTTLE_R * 0.5, BOTTLE_H * 0.32), parent=b_last)
box("tag_card", (0.075, 0.003, 0.042), (-0.045, 0.012, -0.03), M["label"], parent=tag, bevel=0.0)
rod("tag_string", 0.0015, 0.04, (-0.012, 0.006, -0.01), M["ink"], parent=tag, rot=(0, 0.9, 0))
kit.text("tag_text", "3000円", 0.021, (-0.045, 0.0145, -0.03), M["ink"], rot=(PI / 2, 0, PI), parent=tag)

# 出番：はじめに見せないもの
for o in (b_mine, b_last, *coins, *mine):
    kit.show(o, 1, False)
kit.show(b_put, 1, False)

# ---- 光 ----------------------------------------------------------------------

key = light("key", "AREA", (2.6, -3.2, 3.4), 420, (1.0, 0.93, 0.85), size=3.0, target=(0.3, 0.6, 1.0))
fill = light("fill", "AREA", (-1.2, -3.0, 2.2), 180, (0.85, 0.9, 1.0), size=2.5, target=(-0.4, 1.0, 1.0))
sun = light("window_light", "AREA", (-2.0, -0.4, 1.6), 140, (1.0, 0.85, 0.6), size=1.2, target=(0.0, 0.4, 0.8))
pend = light("pendant", "POINT", (CX - 0.1, 0.3, 2.0), 70, (1.0, 0.75, 0.48), size=0.1)
shelf_glow = light("shelf_glow", "AREA", (sx, 1.2, 2.3), 30, (0.75, 0.88, 1.0), size=1.6, target=(sx, SHELF_Y, 1.0))

# 昼 → 夜（3段落の初め、私が出ていったあと）
NIGHT0, NIGHT1 = S[8]["start"] + 1.0, S[9]["start"]


def fade(obj_data, path, day, night):
    setattr(obj_data, path, day)
    obj_data.keyframe_insert(path, frame=F(NIGHT0))
    setattr(obj_data, path, night)
    obj_data.keyframe_insert(path, frame=F(NIGHT1))
    setattr(obj_data, path, day)


for l_, night in ((key, 25), (fill, 6), (sun, 0), (pend, 120), (shelf_glow, 90)):
    fade(l_.data, "energy", l_.data.energy, night)
wsock = kit.emission_socket(M["window"])
wcol = M["window"].node_tree.nodes.get("Principled BSDF").inputs["Emission Color"]
for t, s_, c_ in ((NIGHT0, 1.2, (1.0, 0.82, 0.55, 1)), (NIGHT1, 0.6, (0.10, 0.16, 0.45, 1))):
    wsock.default_value = s_
    wsock.keyframe_insert("default_value", frame=F(t))
    wcol.default_value = c_
    wcol.keyframe_insert("default_value", frame=F(t))
bg = scene.world.node_tree.nodes.get("Background").inputs["Color"]
for t, c_ in ((NIGHT0, (0.02, 0.02, 0.03, 1)), (NIGHT1, (0.004, 0.006, 0.015, 1))):
    bg.default_value = c_
    bg.keyframe_insert("default_value", frame=F(t))

# ---- 動き：1段落（瓶を受け取り、ため息を吹きこむ）-------------------------------------

me.show(1, True)
for c in (me, ob):
    c.turn("spine", 1)
    c.turn("neck", 1)
    c.blinks(1, F(DURATION))
me.expr(F(S[0]["start"]), sad=0.6)            # 疲れた顔で来る

HAND_OVER = (CX - 0.12, 0.22, TOP + 0.12)       # カウンターの上、二人の手が出会うところ
t_give = S[1]["start"]
ob.turn("spine", F(t_give))
ob.reach(OB_HAND, F(t_give + 0.9), world=HAND_OVER, fingers=(1, 0, 0), thumb=(0, 0, 1))
ob.turn("spine", F(t_give + 0.9), pitch=0.25)
ob.expr(F(t_give + 0.5), smile=0.7)
me.reach(ME_HAND, F(t_give + 1.6), world=(HAND_OVER[0] - 0.1, HAND_OVER[1], HAND_OVER[2]),
         fingers=(1, 0, 0), thumb=(0, 0, 1))
T_SWAP = t_give + 1.9
kit.show(b_give, F(T_SWAP), False)
kit.show(b_mine, F(T_SWAP), True)
kit.show(b_mine_cork, F(T_SWAP), False)     # ふたはまだ（ため息を入れてから閉める）
ob.hang(OB_HAND, F(T_SWAP + 0.8))
ob.turn("spine", F(T_SWAP + 0.8))
# 口もとへ
T_MOUTH = T_SWAP + 1.0
me.reach(ME_HAND, F(T_MOUTH), local=(0.26, -0.06, ME_EYE - 0.17), fingers=(1, 0, 0), thumb=(0, 0, 1))   # 瓶の口が口もとの下
me.turn("neck", F(T_MOUTH), pitch=0.12)
SIGH0, SIGH1 = T_MOUTH + 0.2, S[1]["end"]
me.expr(F(SIGH0), blink=0.7, open=0.5, sad=0.3)

# ため息：口から物は出さない（白い玉は「気持ち悪い」でボツ。2026-11-26）。
# 目を閉じて肩を落とす（胸を張った姿勢からゆっくり前へ沈む）→ 瓶の中のもやが育って、ふわっと光る
me.turn("spine", F(SIGH0), pitch=-0.08)
me.turn("spine", F(SIGH1 - 0.6), pitch=0.08)
me.turn("neck", F(SIGH1 - 0.6), pitch=0.18)
me.expr(F(SIGH1 - 0.6), blink=1.0, open=0.25, sad=0.4)
mist_mine = material("mist_mine", (0.85, 0.95, 1.0), rough=1.0, emission=(0.75, 0.90, 1.0), strength=1.6)
b_mine_mist.data.materials.clear()
b_mine_mist.data.materials.append(mist_mine)
ms = kit.emission_socket(mist_mine)
for t, v in ((SIGH0, 0.8), (SIGH1 - 0.5, 1.6), (SIGH1 - 0.1, 6.0), (S[2]["start"] + 0.6, 1.6)):
    ms.default_value = v
    ms.keyframe_insert("default_value", frame=F(t))
glow_mine = light("glow_mine", "POINT", (0, 0, 0), 0, (0.7, 0.88, 1.0), size=0.02)
glow_mine.parent = b_mine
glow_mine.location = (0, 0, -BOTTLE_H * 0.14)
for t, v in ((SIGH0, 0.0), (SIGH1 - 0.5, 0.5), (SIGH1 - 0.1, 3.0), (S[2]["start"] + 0.6, 0.0)):
    glow_mine.data.energy = v
    glow_mine.data.keyframe_insert("energy", frame=F(t))
# 瓶の中のもやが育つ
b_mine_mist.scale = (0.001,) * 3
b_mine_mist.keyframe_insert("scale", frame=F(SIGH0))
b_mine_mist.scale = (0.9, 0.9, 1.17)
b_mine_mist.keyframe_insert("scale", frame=F(SIGH1))

# 2文目：ふたを閉め、カウンターに置くと、百円玉が3枚
t2 = S[2]["start"]
kit.show(b_mine_cork, F(t2 + 0.3), True)
me.expr(F(t2 + 0.3), blink=0, open=0, sad=0, smile=0.5)
me.turn("neck", F(t2 + 0.3))
me.turn("spine", F(t2 + 0.5))           # 肩を落とした姿勢から戻る
me.reach(ME_HAND, F(t2 + 1.2), world=(CX - 0.26, 0.25, TOP + BOTTLE_H / 2 + 0.01), fingers=(1, 0, 0), thumb=(0, 0, 1))
kit.show(b_mine, F(t2 + 1.3), False)
kit.show(b_put, F(t2 + 1.3), True)
me.hang(ME_HAND, F(t2 + 2.0))
ob.reach(OB_HAND, F(t2 + 1.6), world=(CX - 0.08, 0.06, TOP + 0.06), fingers=(1, 0, -0.3), thumb=(0, 0, 1))
ob.turn("spine", F(t2 + 1.6), pitch=0.2)
for k, c_ in enumerate(coins):
    kit.show(c_, F(t2 + 1.9 + 0.45 * k), True)
ob.hang(OB_HAND, F(S[2]["end"] - 0.2))
ob.turn("spine", F(S[2]["end"] - 0.2))

# ---- 動き：2段落（何日も通う。棚に私の瓶が増える）------------------------------------

t3 = S[3]["start"]
kit.show(b_put, F(t3), False)
for c_ in coins:
    kit.show(c_, F(t3), False)
# 日ごとの服（色をパッと変える）と瓶
DAYS = [   # (秒, 上着の色, 表情)
    (t3, (0.45, 0.06, 0.08), {"sad": 1.0, "smile": 0.0}),
    (S[3]["start"] + 1.9, (0.10, 0.30, 0.16), {"sad": 1.0}),
    (S[4]["start"], (0.55, 0.45, 0.30), {"sad": 0.4}),
    (S[4]["start"] + 1.8, (0.30, 0.45, 0.65), {"sad": 0.0, "smile": 1.0}),
]
top_mats = [m for o in me.meshes for m in o.data.materials if m and m.name.split(".")[0] == "top"]


def dress(t, color):
    for m in top_mats:
        sock = m.node_tree.nodes.get("Principled BSDF").inputs["Base Color"]
        sock.default_value = (*color, 1)
        sock.keyframe_insert("default_value", frame=F(t))


dress(0, (0.08, 0.16, 0.40))
for t, colr, face in DAYS:
    dress(t, colr)
    me.expr(F(t) + 3, ease=3, **face)
for k, o in enumerate(mine):
    kit.show(o, F(t3 + 0.3 + 1.25 * k), True)
me.turn("spine", F(S[4]["start"] + 1.8))
me.turn("spine", F(S[4]["start"] + 2.6), pitch=-0.1)   # 胸が軽くなる（少し胸を張る）

# 誰が買うのか聞く
t5 = S[5]["start"]
me.turn("spine", F(t5), pitch=-0.1)
me.turn("spine", F(t5 + 0.6))
me.expr(F(t5), smile=0.2)
me.turn("neck", F(t5 + 0.3))
me.turn("neck", F(t5 + 1.2), roll=0.18)
me.talk(F(t5 + 0.1), F(S[5]["end"] - 0.1))
me.turn("neck", F(S[6]["start"] + 0.5), roll=0.18)
me.turn("neck", F(S[6]["start"] + 1.2))
# おばあさんが答えて、笑う
t6 = S[6]["start"]
ob.turn("spine", F(t6))
ob.turn("spine", F(t6 + 0.6), pitch=0.15)
ob.expr(F(t6), smile=0.3)
ob.talk(F(t6 + 0.1), F(S[6]["end"] - 0.1))
t7 = S[7]["start"]
ob.expr(F(t7 + 0.2), smile=1.0, blink=0.6)
for k in range(3):   # 肩をゆらして笑う
    ob.turn("neck", F(t7 + 0.3 + 0.45 * k), pitch=0.15)
    ob.turn("neck", F(t7 + 0.5 + 0.45 * k), pitch=-0.05)
ob.turn("neck", F(S[7]["end"]))
ob.turn("spine", F(S[7]["end"]))
ob.expr(F(S[7]["end"] + 0.3), blink=0, smile=0.4)
me.expr(F(t7 + 0.4), smile=0.0)

# ---- 動き：3段落（行かなくなる → 夜 → 棚の前に立っている）---------------------------------

t8 = S[8]["start"]
me.expr(F(t8 + 0.2), smile=0.6)
kit.walk(me, F, t8 + 0.6, t8 + 2.6, (-0.9, -1.6))
T_GONE = t8 + 3.3
me.show(F(T_GONE), False)
# 夜：おばあさんは一人でうとうと、時計が早回り
ob.turn("neck", F(S[9]["start"]))
ob.turn("neck", F(S[9]["start"] + 1.0), pitch=0.45)
ob.expr(F(S[9]["start"] + 1.0), blink=1.0, smile=0.0)
hand_h.rotation_euler = (0, 0, 0)
hand_m.rotation_euler = (0, 0, 0)
for e_, turns in ((hand_h, 0.0), (hand_m, 0.0)):
    e_.keyframe_insert("rotation_euler", frame=1)
    e_.keyframe_insert("rotation_euler", frame=F(S[9]["start"]))
hand_h.rotation_euler = (0, 2 * PI * 0.75, 0)
hand_m.rotation_euler = (0, 2 * PI * 9, 0)
for e_ in (hand_h, hand_m):
    e_.keyframe_insert("rotation_euler", frame=F(S[9]["end"] + 0.2))

# スーツの私が、棚の前に立っている
t10 = S[10]["start"]
T_BACK = t10 + 1.0
STAND_AT = (SLOTS[PICK] + 0.05, SHELF_Y - 0.62)
me.jump(F(T_BACK), xy=STAND_AT, facing=PI / 2)
me.show(F(T_BACK), True)
dress(T_BACK, (0.035, 0.035, 0.045))
for m in [m for o in me.meshes for m in o.data.materials if m and m.name.split(".")[0] == "bottom"]:
    sock = m.node_tree.nodes.get("Principled BSDF").inputs["Base Color"]
    sock.keyframe_insert("default_value", frame=1)
    sock.default_value = (0.03, 0.03, 0.04, 1)
    sock.keyframe_insert("default_value", frame=F(T_BACK))
    bottom_tree = m.node_tree
me.expr(F(T_BACK), ease=1, smile=0.0, sad=0.5, blink=0.0)
for side in ("L", "R"):
    me.hang(side, F(T_BACK))
me.turn("neck", F(T_BACK), pitch=0.0)
ob.turn("neck", F(t10 + 2.0), pitch=0.45)
ob.turn("neck", F(t10 + 2.8))                       # 目を覚ます
ob.expr(F(t10 + 2.8), blink=0.0, smile=0.8)

# 瓶を手に取る
t11 = S[11]["start"]
pick_at = mine[PICK].location
me.reach(ME_HAND, F(t11 + 0.6), world=(pick_at.x - 0.03, pick_at.y - 0.10, pick_at.z),
         fingers=(1, 0, 0), thumb=(0, 0, 1))
me.turn("spine", F(t11 + 0.6), pitch=0.1)
T_TAKE = t11 + 0.8
kit.show(mine[PICK], F(T_TAKE), False)
kit.show(b_last, F(T_TAKE), True)
# ふり向いて、胸の前で瓶を見る
T_TURN = t11 + 1.6
me.face(F(T_TURN), -PI / 2 + 0.25)
me.turn("spine", F(T_TURN))
me.reach(ME_HAND, F(T_TURN + 0.4), local=(0.30, -0.04, ME_EYE - 0.44), fingers=(1, 0, 0), thumb=(0, 0, 1))
me.turn("neck", F(T_TURN + 0.4), pitch=0.35)
me.expr(F(S[12]["start"] + 0.5), sad=0.0, surprise=1.0, open=0.6, blink=0.0)
me.turn("neck", F(S[12]["start"] + 0.9), pitch=0.15)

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
    "wide":       ((2.4, -4.6, 2.7), (-0.2, 0.9, 1.25)),
    "wide_in":    ((1.9, -3.7, 2.2), (0.3, 0.6, 1.2)),
    "counter":    ((0.95, -2.1, 1.55), (0.95, 0.3, 1.2)),
    # 顔のショットは、顔が字幕（画面の上から 45%）より上に来るよう、狙いを顔より下にする
    "me_face":    ((1.25, -0.95, 1.5), (0.55, 0.2, ME_EYE - 0.44)),
    "sigh":       ((1.4, -1.2, 1.3), (0.62, 0.12, ME_EYE - 0.50)),   # 顔と瓶を字幕より上に（少し引く）
    "coins":      ((0.75, -0.55, 1.35), (0.88, 0.12, 0.98)),
    "day":        ((1.75, -1.65, 1.35), (-0.15, 0.75, ME_EYE - 0.62)),   # 私（服の色が日ごとに変わる）と、奥の棚
    "shelf_mine": ((-0.95, 0.55, 1.2), (-1.25, 1.8, 1.05)),
    "talk":       ((0.75, -1.75, 1.5), (0.85, 0.3, min(ME_EYE, OB_EYE) - 0.42)),
    "ob_face":    ((0.35, -0.85, 1.45), (1.42, 0.35, OB_EYE - 0.42)),
    "night":      ((1.4, -3.4, 2.1), (0.2, 1.2, 1.4)),
    "clock":      ((0.75, 0.6, 1.75), (CX, 1.95, 2.0)),
    "back":       ((-0.2, -0.5, 1.55), (STAND_AT[0], SHELF_Y, 1.2)),
}
CUT = "cut"   # この時刻でパッと切り替える（前のショットのまま1コマ前まで）
CUTS = [   # (秒, ショット[, CUT])。CUT がなければ、前のキーからなめらかに動く
    (0.0, "wide"), (S[0]["end"], "wide_in"),
    (S[1]["start"], "counter"), (S[1]["start"] + 1.8, "counter"),
    (S[1]["start"] + 2.6, "sigh"), (S[1]["end"], "sigh"),
    (S[2]["start"] + 0.8, "coins"), (S[2]["end"], "coins"),
    (S[3]["start"], "day", CUT), (S[4]["start"] - 0.1, "day"),
    (S[4]["start"], "shelf_mine", CUT), (S[4]["start"] + 1.7, "shelf_mine"),
    (S[4]["start"] + 1.8, "me_face", CUT), (S[5]["start"], "me_face"),
    (S[5]["start"] + 0.8, "talk"), (S[6]["start"] - 0.1, "talk"),
    (S[6]["start"] + 0.6, "ob_face"), (S[7]["end"], "ob_face"),
    (S[8]["start"] + 0.5, "wide_in"), (S[9]["start"] - 0.3, "night"),
    (S[9]["start"] + 0.8, "clock"), (S[9]["end"], "clock"),
    (S[10]["start"] + 0.4, "night"), (S[10]["start"] + 2.2, "back"),
    (S[11]["start"] + 0.9, "back"),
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

# ふり向いたあと：瓶の名前 → 値札 → 顔（人形の位置から計算する）
scene.frame_set(F(T_TURN + 0.6))
bpy.context.view_layer.update()
bw = b_last.matrix_world.translation.copy()
fw = me.local((1.0, 0, 0)) - me.local((0, 0, 0))   # 今の前の向き
head = me.local((0.05, 0, ME_EYE))
REVEAL = [
    (T_TURN + 0.8, bw + fw * 0.6 + kit.Vector((0, 0, 0.12)), bw + kit.Vector((0, 0, 0.09))),
    (S[12]["start"], bw + fw * 0.45 + kit.Vector((0, 0, 0.10)), bw + kit.Vector((0, 0, 0.08))),
    (S[12]["start"] + 0.9, head + fw * 0.95 + kit.Vector((0, 0, -0.15)), bw + (head - bw) * 0.2),
    (DURATION, head + fw * 1.15 + kit.Vector((0, 0, -0.12)), bw + (head - bw) * 0.15),
]
for t, loc, tgt in REVEAL:
    cam.location = loc
    cam.keyframe_insert("location", frame=F(t))
    target.location = tgt
    target.keyframe_insert("location", frame=F(t))

for id_ in [*[m.node_tree for m in top_mats], bottom_tree]:   # 服の色はパッと変える
    kit.make_constant(id_)

kit.render(args, scene, F)
