# 로우폴리 만들기 (그림 파일은 읽기만 합니다)
#
# 1) 3D 몬스테라 데이터 (garden-lowpoly.html 시험판)
#    images/plants의 그림(sprout_3, monstera_grow, monstera_done)에서 잎 윤곽, 구멍, 화분 옆모습을 뽑아
#    garden-lowpoly-data.js로 씁니다.
#      python3 garden-lowpoly-extract.py
#
# 2) 로우폴리 그림 (온실 화면, 컬렉션, 도감에서 씀)
#    images/plants의 모든 그림을 같은 크기의 로우폴리 PNG로 바꿔 images/plants-lowpoly에 새로 씁니다.
#    윤곽은 1)과 같은 함수(trace, closed_dp)로 뽑고, 면 크기도 3D 몬스테라와 같게
#    (안쪽 면 30px, 윤곽 변 14px) 잡습니다. 면 색은 그 면 안의 그림 색 평균입니다.
#      python3 garden-lowpoly-extract.py images              # 전부
#      python3 garden-lowpoly-extract.py images plum_done    # 하나만
#
# 3) 입체 면 데이터 (온실 키우기 화면, 도감 패널의 lowpoly3d.js가 씀)
#    2)와 같은 삼각형을 앞뒤로 두께를 주고 옆면으로 막은 닫힌 몸으로 만들어 images/plants-lowpoly/mesh/{그림}.json에 씁니다.
#    앞에서 보면 2)의 그림과 같은 면, 같은 색입니다. 화분은 원통으로 둥글게, 화분 입구의 회색 톱니는 화분 색으로 덮습니다.
#      python3 garden-lowpoly-extract.py mesh              # 전부
#      python3 garden-lowpoly-extract.py mesh pine_done    # 하나만
#    컬렉션과 첫 화면에 쓰는 한 각도 그림(images/plants-3d)은 이 면 데이터를 브라우저에서 그려 저장한 것입니다.
#
# 필요한 것: Python 3, numpy, Pillow, matplotlib(2번의 삼각분할)
# 잎 영역(region)은 손으로 잡은 다각형입니다. 다른 잎과 겹치는 곳만 정확하면 되고, 바깥쪽은 넉넉해도 그림 윤곽을 따라갑니다.
import json, sys
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import os
ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, "images", "plants") + os.sep
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "garden-lowpoly-data.js")

# 잎마다: 그림 이름, 영역(손으로 그린 다각형, 다른 잎과 겹치는 곳만 정확하게), 잎자루 붙는 점, 잎끝, 깊이(z, 화면 쪽이 +)
STAGES = {
    "sprout": {
        "image": "sprout_3",
        "leaves": {
            "s1": {"region": [(295, 465), (399, 465), (399, 532), (295, 532)], "attach": (400, 522), "tip": (318, 492), "z": 0.06},
            "s2": {"region": [(399, 460), (495, 460), (495, 532), (399, 532)], "attach": (402, 520), "tip": (472, 484), "z": -0.06},
        },
        "stems": {"s1": {"pts": [(402, 598), (402, 560), (400, 522)], "w": 9}},
    },
    "grow": {
        "image": "monstera_grow",
        "leaves": {
            "g1": {"region": [(150, 280), (420, 280), (420, 420), (405, 432), (370, 445), (330, 470), (290, 482), (150, 482)], "attach": (318, 452), "tip": (168, 388), "z": -0.15},
            "g2": {"region": [(425, 330), (715, 330), (715, 520), (552, 520), (548, 420), (520, 404), (480, 400), (440, 405), (420, 420), (420, 345)], "attach": (480, 440), "tip": (695, 380), "z": -0.45},
            "g3": {"region": [(330, 470), (370, 445), (405, 432), (440, 405), (480, 400), (520, 404), (548, 420), (552, 520), (570, 665), (440, 640), (420, 600), (380, 585), (334, 560)], "attach": (445, 455), "tip": (556, 650), "z": 0.35},
            "g4": {"region": [(212, 505), (318, 505), (328, 540), (318, 562), (212, 562)], "attach": (306, 546), "tip": (226, 521), "z": -0.25},
        },
        "stems": {
            "g1": {"pts": [(396, 598), (388, 540), (365, 490), (330, 455)], "w": 12},
            "g2": {"pts": [(410, 598), (425, 530), (450, 480), (480, 440)], "w": 12},
            "g3": {"pts": [(415, 598), (432, 540), (442, 495), (445, 455)], "w": 12},
            "g4": {"pts": [(398, 600), (372, 586), (340, 566), (306, 546)], "w": 10},
        },
    },
    "done": {
        "image": "monstera_done",
        "leaves": {
            "a": {"region": [(60, 100), (300, 95), (395, 112), (425, 160), (440, 200), (452, 245), (450, 290), (420, 330), (388, 365), (358, 398), (350, 455), (290, 455), (282, 445), (262, 474), (240, 502), (218, 530), (198, 492), (180, 452), (165, 422), (150, 407), (110, 395), (60, 385)], "attach": (315, 285), "tip": (218, 527), "z": 0.0},
            "b": {"region": [(395, 40), (720, 40), (720, 230), (560, 232), (470, 228), (452, 245), (440, 200), (425, 160), (395, 112)], "attach": (442, 224), "tip": (690, 135), "z": -0.5},
            "c": {"region": [(458, 228), (720, 228), (720, 352), (600, 352), (560, 332), (530, 314), (505, 306), (470, 306), (458, 292)], "attach": (528, 292), "tip": (690, 335), "z": -0.3},
            "d": {"region": [(60, 385), (150, 400), (200, 395), (260, 378), (330, 378), (372, 440), (376, 470), (372, 565), (60, 575)], "attach": (306, 458), "tip": (118, 548), "z": -0.45},
            "e": {"region": [(395, 440), (440, 432), (458, 395), (480, 378), (635, 370), (635, 655), (385, 655), (380, 560)], "attach": (440, 452), "tip": (605, 630), "z": 0.45},
        },
        "stems": {
            "a": {"pts": [(395, 598), (385, 520), (372, 420), (350, 340), (315, 285)], "w": 13},
            "b": {"pts": [(406, 598), (405, 500), (410, 400), (420, 300), (442, 224)], "w": 12},
            "c": {"pts": [(414, 598), (440, 480), (470, 400), (500, 340), (528, 292)], "w": 11},
            "d": {"pts": [(398, 598), (385, 560), (360, 510), (332, 476), (306, 458)], "w": 12},
            "e": {"pts": [(420, 598), (430, 520), (440, 452)], "w": 12},
        },
    },
}
POT_IMAGE = "sprout_3"  # 잎에 가리지 않은 화분


def load(name):
    im = Image.open(SRC + name + ".png").convert("RGBA")
    a = np.array(im).astype(int)
    alpha = np.array(im.getchannel("A").filter(ImageFilter.BoxBlur(1.5))).astype(int)
    return a, alpha


def poly_mask(poly, shape):
    m = Image.new("L", (shape[1], shape[0]), 0)
    ImageDraw.Draw(m).polygon([tuple(p) for p in poly], fill=255)
    return np.array(m) > 0


def morph(mask, size, op):
    im = Image.fromarray((mask * 255).astype(np.uint8))
    im = im.filter(ImageFilter.MinFilter(size) if op == "min" else ImageFilter.MaxFilter(size))
    return np.array(im) > 0


def components(mask):
    H, W = mask.shape
    lab = np.zeros((H, W), int)
    n = 0
    sizes = []
    ys, xs = np.nonzero(mask)
    for y, x in zip(ys, xs):
        if lab[y, x]:
            continue
        n += 1
        q = deque([(y, x)])
        lab[y, x] = n
        cnt = 0
        while q:
            cy, cx = q.popleft()
            cnt += 1
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ny, nx = cy + dy, cx + dx
                if 0 <= ny < H and 0 <= nx < W and mask[ny, nx] and not lab[ny, nx]:
                    lab[ny, nx] = n
                    q.append((ny, nx))
        sizes.append(cnt)
    return lab, sizes


N8 = [(0, -1), (-1, -1), (-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1)]


def trace(mask):
    pad = np.pad(mask, 1)
    ys, xs = np.nonzero(pad)
    i = np.lexsort((xs, ys))[0]
    sy, sx = int(ys[i]), int(xs[i])
    p = (sy, sx)
    bd = 0  # 서쪽에서 들어옴
    start = (p, bd)
    pts = []
    for _ in range(200000):
        pts.append((p[1] - 1 + 0.5, p[0] - 1 + 0.5))
        moved = False
        for k in range(1, 9):
            d = (bd + k) % 8
            q = (p[0] + N8[d][0], p[1] + N8[d][1])
            if pad[q]:
                pb = (bd + k - 1) % 8
                b = (p[0] + N8[pb][0], p[1] + N8[pb][1])
                diff = (b[0] - q[0], b[1] - q[1])
                bd = N8.index(diff)
                p = q
                moved = True
                break
        if not moved or (p, bd) == start:
            break
    return pts


def dp(pts, eps):
    if len(pts) < 3:
        return pts
    a = np.array(pts)
    keep = np.zeros(len(a), bool)
    keep[0] = keep[-1] = True
    stack = [(0, len(a) - 1)]
    while stack:
        s, e = stack.pop()
        if e <= s + 1:
            continue
        seg = a[e] - a[s]
        L = np.hypot(*seg) or 1e-9
        d = np.abs(seg[0] * (a[s + 1:e, 1] - a[s, 1]) - seg[1] * (a[s + 1:e, 0] - a[s, 0])) / L
        j = int(np.argmax(d))
        if d[j] > eps:
            m = s + 1 + j
            keep[m] = True
            stack += [(s, m), (m, e)]
    return [tuple(map(float, p)) for p in a[keep]]


def closed_dp(pts, eps):
    # 닫힌 선: 가장 먼 두 점으로 나눠 단순화
    a = np.array(pts)
    i = 0
    j = int(np.argmax(np.hypot(*(a - a[0]).T)))
    p1 = dp(pts[i : j + 1], eps)
    p2 = dp(pts[j:] + pts[:1], eps)
    return p1[:-1] + p2[:-1]


def area(poly):
    a = np.array(poly)
    return 0.5 * float(np.sum(a[:, 0] * np.roll(a[:, 1], -1) - np.roll(a[:, 0], -1) * a[:, 1]))


def ccw(poly):  # 그림 좌표(y 아래)에서 화면상 반시계 → 월드(y 위)에서 반시계가 되게 통일
    return poly if area(poly) < 0 else poly[::-1]


def leaf_shape(rgba, alpha, region):
    H, W = alpha.shape
    r, g, b = rgba[:, :, 0], rgba[:, :, 1], rgba[:, :, 2]
    green = (alpha > 120) & (g > r + 8) & (g >= b - 10)
    m = green & poly_mask(region, (H, W))
    m = morph(morph(m, 3, "min"), 3, "max")  # 잎 가장자리 붓 자국을 정리합니다 (줄기는 영역 다각형으로 뺍니다)
    lab, sizes = components(m)
    if not sizes:
        return None
    big = lab == (int(np.argmax(sizes)) + 1)
    # 구멍: 바깥과 이어지지 않은 빈 곳
    ys, xs = np.nonzero(big)
    y0, y1, x0, x1 = ys.min() - 2, ys.max() + 3, xs.min() - 2, xs.max() + 3
    sub = ~big[y0:y1, x0:x1]
    hl, hs = components(sub)
    border = set(np.unique(np.concatenate([hl[0], hl[-1], hl[:, 0], hl[:, -1]])))
    holes = []
    filled = big.copy()
    for k, s in enumerate(hs, 1):
        if k in border:
            continue
        hm = np.zeros_like(big)
        hm[y0:y1, x0:x1] = hl == k
        filled |= hm
        if s < 60:
            continue  # 붓 자국 같은 작은 틈은 메웁니다
        hp = closed_dp(trace(hm), 2.2)
        if len(hp) >= 3:
            holes.append(ccw(hp)[::-1])  # 구멍은 반대 방향
    outline = ccw(closed_dp(trace(filled), 2.0))
    return {"outline": outline, "holes": holes, "area": int(filled.sum())}


def pot_profile():
    rgba, alpha = load(POT_IMAGE)
    rows = []
    for y in range(590, 780):
        xs = np.nonzero(alpha[y] > 120)[0]
        xs = xs[(xs > 240) & (xs < 560)]
        if len(xs) > 20:
            rows.append((y, int(xs.min()), int(xs.max())))
    top = rows[0][0]
    bottom = rows[-1][0]
    cx = float(np.median([(a + b) / 2 for _, a, b in rows]))
    return {"top": top, "bottom": bottom, "cx": cx, "rows": rows[::3] + ([rows[-1]] if (len(rows) - 1) % 3 else [])}


def main():
    data = {"stages": {}, "pot": pot_profile()}
    for key, st in STAGES.items():
        rgba, alpha = load(st["image"])
        leaves = {}
        for lk, L in st["leaves"].items():
            shp = leaf_shape(rgba, alpha, L["region"])
            leaves[lk] = {**shp, "attach": L["attach"], "tip": L["tip"], "z": L["z"]}
            print(key, lk, "pts", len(shp["outline"]), "holes", len(shp["holes"]), "area", shp["area"], file=sys.stderr)
        data["stages"][key] = {"image": st["image"], "leaves": leaves, "stems": st["stems"]}
    r1 = lambda v: round(v, 1)
    def clean(o):
        if isinstance(o, float):
            return r1(o)
        if isinstance(o, (list, tuple)):
            return [clean(x) for x in o]
        if isinstance(o, dict):
            return {k: clean(v) for k, v in o.items()}
        return o
    data = clean(data)
    if OUT.endswith(".js"):
        with open(OUT, "w") as f:
            f.write("// garden-lowpoly-extract.py가 그림에서 뽑은 값입니다. 직접 고치지 말고 스크립트를 다시 돌리세요.\n")
            f.write("window.ONSIL_LOWPOLY_DATA = ")
            json.dump(data, f, separators=(",", ":"))
            f.write(";\n")
    else:
        json.dump(data, open(OUT, "w"))


# ---------------------------------------------------------------
# 2) 로우폴리 그림
# ---------------------------------------------------------------
LOWPOLY_OUT = os.path.join(ROOT, "images", "plants-lowpoly") + os.sep
# 3D 몬스테라(garden-lowpoly.js)의 LP.grid, LP.edge와 같은 값 (그림 800px 기준)
LOWPOLY = {"grid": 30, "edge": 14}
# 형태가 뭉개지는 그림만 조각을 잘게 (모양은 그대로, 면 수만 늘림)
LOWPOLY_FINER = {
    # 매화: 작은 꽃이 동그라미로 뭉개져서
    "plum_grow": (15, 7),
    "plum_done": (15, 7),
    # 소나무: 잎 덩어리의 결이 뭉개져서
    "pine_grow": (20, 10),
    "pine_done": (20, 10),
}
# 큰 그림 위에 얹는 조각 그림(128px)은 화면에서 그림 칸 폭의 약 10%(800px 기준 80px)로 작게 보입니다.
# 화면에서 같은 면 크기가 되도록 조각 그림 px로 바꿔 씁니다.
PIECE_SHOWN_PX = 80


def densify_closed(poly, step):
    out = []
    n = len(poly)
    for i in range(n):
        a = np.array(poly[i])
        b = np.array(poly[(i + 1) % n])
        k = max(1, int(np.ceil(np.hypot(*(b - a)) / step)))
        for t in range(k):
            out.append(tuple(a + (b - a) * t / k))
    return out


def lowpoly_points(mask, grid, edge, seed):
    # 윤곽점: 덩어리마다 바깥 윤곽과 안쪽 구멍 둘레를 따라 edge 간격으로
    pts = []
    lab, sizes = components(mask)
    for k, size in enumerate(sizes, 1):
        if size < 12:
            continue  # 붓 끝 점 몇 개는 버립니다
        comp = lab == k
        pts += densify_closed(closed_dp(trace(comp), 2.0), edge)
        ys, xs = np.nonzero(comp)
        y0, y1, x0, x1 = ys.min() - 2, ys.max() + 3, xs.min() - 2, xs.max() + 3
        sub = np.zeros((y1 - y0, x1 - x0), bool)
        yy0, xx0 = max(y0, 0), max(x0, 0)
        sub[yy0 - y0 : min(y1, mask.shape[0]) - y0, xx0 - x0 : min(x1, mask.shape[1]) - x0] = ~comp[yy0 : y1, xx0 : x1]
        hl, hs = components(sub)
        border = set(np.unique(np.concatenate([hl[0], hl[-1], hl[:, 0], hl[:, -1]])))
        for h, hsz in enumerate(hs, 1):
            if h in border or hsz < 30:
                continue
            hm = np.zeros(mask.shape, bool)
            hy, hx = np.nonzero(hl == h)
            hm[hy + y0, hx + x0] = True
            pts += densify_closed(closed_dp(trace(hm), 2.0), edge)
    # 안쪽 점: 엇갈린 격자 (grid 간격) + 조금 흔들기. 윤곽에 너무 가까운 점은 뺍니다
    rng = np.random.default_rng(seed)
    inner = morph(mask, max(3, int(edge * 0.8) | 1), "min")
    H, W = mask.shape
    row_h = grid * 0.866
    for r in range(int(H / row_h) + 1):
        y = r * row_h
        for x in np.arange((r % 2) * grid / 2, W, grid):
            jx, jy = rng.uniform(-0.22, 0.22, 2) * grid
            px, py = x + jx, y + jy
            if 0 <= px < W and 0 <= py < H and inner[int(py), int(px)]:
                pts.append((px, py))
    return np.array(pts)


def lowpoly_mesh(name, grid, edge):
    """평면 로우폴리의 면: 점, 남긴 면(점 번호 3개), 면 색. 그림(2번)과 입체(3번)가 같은 면을 씁니다"""
    from matplotlib.tri import Triangulation

    rgba, alpha = load(name)
    H, W = alpha.shape
    mask = alpha > 120
    pts = lowpoly_points(mask, grid, edge, seed=sum(map(ord, name)))
    pts = np.unique(np.round(pts, 1), axis=0)
    tris = Triangulation(pts[:, 0], pts[:, 1]).triangles
    tp = pts[tris]
    longest = np.max(np.hypot(*(tp - np.roll(tp, 1, axis=1)).transpose(2, 0, 1)), axis=1)
    # 면마다 번호를 칠해 그 안의 그림 색을 평균 냅니다
    idmap = Image.new("I", (W, H), 0)
    d = ImageDraw.Draw(idmap)
    for i, t in enumerate(tris, 1):
        d.polygon([tuple(pts[j]) for j in t], fill=i)
    ids = np.array(idmap)
    n = len(tris) + 1
    total = np.bincount(ids.ravel(), minlength=n)
    inside = np.bincount(ids[mask], minlength=n)
    a = rgba[:, :, 3].astype(float)
    sums = [np.bincount(ids.ravel(), weights=(rgba[:, :, c] * a).ravel(), minlength=n) for c in range(3)]
    asum = np.bincount(ids.ravel(), weights=a.ravel(), minlength=n)
    faces, cols = [], []
    for i, t in enumerate(tris, 1):
        if total[i] == 0 or inside[i] / total[i] < 0.5 or asum[i] == 0:
            continue  # 그림 밖 면은 버립니다
        if longest[i - 1] > grid * 2.5:
            continue  # 바깥 둘레를 길게 잇는 가는 조각 (그림에 없는 선이 생김)
        faces.append(t)
        cols.append(tuple(int(round(sums[c][i] / asum[i])) for c in range(3)))
    return {"pts": pts, "faces": np.array(faces), "cols": np.array(cols), "W": W, "H": H, "mask": mask}


def lowpoly_image(name, grid, edge):
    m = lowpoly_mesh(name, grid, edge)
    pts, W, H = m["pts"], m["W"], m["H"]
    # 2배로 그린 뒤 줄여 가장자리를 부드럽게
    S = 2
    out = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0))
    od = ImageDraw.Draw(out)
    for t, col in zip(m["faces"], m["cols"]):
        od.polygon([(pts[j][0] * S, pts[j][1] * S) for j in t], fill=tuple(int(c) for c in col) + (255,))
    kept = len(m["faces"])
    out = out.resize((W, H), Image.LANCZOS)
    os.makedirs(LOWPOLY_OUT, exist_ok=True)
    out.save(LOWPOLY_OUT + name + ".png", optimize=True)
    return kept


def images_main(names):
    names = names or sorted(f[:-4] for f in os.listdir(SRC) if f.endswith(".png"))
    for name in names:
        w = Image.open(SRC + name + ".png").width
        k = w / PIECE_SHOWN_PX if w < 400 else 1  # 조각 그림은 화면 크기 기준으로
        grid, edge = LOWPOLY_FINER.get(name, (LOWPOLY["grid"], LOWPOLY["edge"]))
        faces = lowpoly_image(name, grid * k * (w / 800 if w >= 400 else 1), edge * k * (w / 800 if w >= 400 else 1))
        print(name, "grid", round(grid * k, 1), "edge", round(edge * k, 1), "faces", faces, file=sys.stderr)


# ---------- 3) 입체 로우폴리 (2번의 면을 그대로 두고 깊이만 더함) ----------
# 식물마다 손으로 나누지 않습니다. 모든 그림에 같은 규칙을 씁니다.
#  1. 화분: 그림 아래쪽 덩어리에서 폭이 갑자기 좁아지는 줄(목)을 찾아 그 아래를 화분 줄로 봅니다.
#     화분 줄에 있으면서 초록이 아닌 면이 화분이고, 줄마다 폭을 반지름으로 원통처럼 앞뒤로 부풀립니다.
#  2. 나머지 면은 색으로 잎(초록), 꽃과 열매(분홍, 빨강, 노랑), 줄기(그 밖의 갈색, 검정)로 나눕니다.
#  3. 같은 종류끼리 맞닿은 면을 한 덩어리로 묶습니다. 아주 작은 덩어리와 다른 덩어리에 둘러싸인 덩어리는
#     가장 많이 맞닿은 이웃에 붙입니다 (알로카시아 잎 가운데의 분홍처럼).
#  4. 깊이는 꼭짓점마다 하나만 정합니다. 맞닿은 면은 같은 점을 쓰므로 어느 각도에서도 틈이 없습니다.
#     식물(잎, 줄기, 꽃)은 하나로 이어진 몸입니다. 윤곽에서 멀수록 두껍게 부풀리고, 잎과 꽃 덩어리는
#     줄기 깊이(0) 가까이에서 조금씩만 앞뒤로 비켜 둡니다 (떠 있는 판이 없게).
#  5. 식물과 화분의 윤곽을 따라 앞면과 뒷면을 잇는 옆면을 세워 닫습니다. 화분 입구의 옆면은 뚜껑이 됩니다.
#  6. 화분 입구 위로 솟은 잔 조각(줄기와 테두리 색이 섞인 톱니)은 입구 선으로 내려 없애고,
#     줄기 밑동이 테두리에 바로 닿게 합니다. 정면에서 달라지는 곳은 이 몇 px뿐입니다.
MESH_OUT = os.path.join(ROOT, "images", "plants-lowpoly", "mesh") + os.sep
# 두께 설정 (그림 px, 800px 그림 기준). 한쪽 두께 = edge + cap * (1 - exp(-윤곽까지 거리 / reach))
ROLE = {
    "leaf": {"edge": 7, "cap": 34, "reach": 16},
    "stem": {"edge": 6, "cap": 34, "reach": 12},
    "flower": {"edge": 6, "cap": 18, "reach": 10},
}
NECK = 0.55  # 두 판이 만나는 곳의 두께가 작은 판 가운데 두께의 이 비율보다 얇으면 나눕니다
LAYER = 10  # 잎과 꽃 덩어리를 줄기 깊이에서 앞뒤로 비켜 두는 폭
SMOOTH = 12  # 비켜 둔 깊이를 이웃 꼭짓점끼리 고르는 횟수 (덩어리 사이가 비탈로 이어지게)
RIM_BAND = 24  # 화분 입구에서 이만큼(px) 아래까지를 테두리 띠로 봅니다
RIM_GRAY_SAT = 0.3  # 테두리 띠에서 채도가 이보다 낮고 어두운 면은 회색 조각으로 봅니다
POT_SMOOTH = 30  # 화분 반지름을 위아래 이만큼(px) 안에서 평균 냅니다 (너무 크면 둥근 화분이 상자처럼 됨)
PIECE_EDGE = 0.25  # 조각 그림(꽃, 열매)은 가장자리를 얇게 해서 동전처럼 보이지 않고 둥글게
OVER_POT_FROM = 20  # 화분 입구에서 이만큼 아래부터 (입구 언저리의 잎과 줄기는 그대로)
OVER_POT = 6  # 화분 앞을 가리는 잎을 화분 앞면에서 띄우는 거리 (px)
LID_SHADE = 0.85  # 화분 뚜껑 색 = 입구 쪽 화분 색 × 이 값


LEAF_HUE_MAX = 165  # 이보다 푸른 색(바구니 화분 아래의 하늘색 등)은 잎으로 보지 않습니다


def face_role(rgb):
    import colorsys
    h, sat, v = colorsys.rgb_to_hsv(*(np.array(rgb) / 255.0))
    h *= 360
    if 65 <= h <= LEAF_HUE_MAX and sat > 0.18 and v > 0.25:
        return "leaf"
    if sat > 0.28 and v > 0.55 and (h >= 285 or h <= 20 or 40 <= h < 65):
        return "flower"  # 분홍, 빨강, 노랑 (꽃, 열매)
    return "stem"


def pot_rows(mask):
    """아래에서 위로 올라가며 폭이 갑자기 좁아지는 줄(화분 목)을 찾습니다. {y: (왼쪽, 오른쪽)}
    mask는 초록(잎)을 뺀 그림 영역이라, 화분 위로 늘어진 잎은 폭에 들어가지 않습니다."""
    H, W = mask.shape
    ys = np.nonzero(mask.any(axis=1))[0]
    bottom = ys.max()
    base = mask[bottom - 8 : bottom + 1].any(axis=0).nonzero()[0]
    pad = (base.max() - base.min()) * 0.35
    x0, x1 = int(max(0, base.min() - pad)), int(min(W, base.max() + pad + 1))
    rows, widest = {}, 0
    for y in range(bottom, ys.min(), -1):
        xs = np.nonzero(mask[y, x0:x1])[0]
        w = len(xs)
        if widest and w < widest * 0.5:
            break
        widest = max(widest, w)
        if w:
            rows[y] = (x0 + xs.min(), x0 + xs.max())
    return rows


def green_mask(name):
    """그림에서 초록(잎) 픽셀"""
    hsv = np.array(Image.open(SRC + name + ".png").convert("RGB").convert("HSV")).astype(int)
    h, sat, v = hsv[..., 0] * 360 / 255, hsv[..., 1], hsv[..., 2]
    return (h >= 65) & (h <= LEAF_HUE_MAX) & (sat > 46) & (v > 64)


def mesh3d(name, grid, edge, unit, has_pot=True):
    """unit: 이 그림 px가 800px 그림 px로 몇 px인지 (두께를 화면 크기에 맞춤). 조각 그림은 화분이 없습니다"""
    m = lowpoly_mesh(name, grid, edge)
    pts, faces, cols, W = m["pts"], m["faces"], m["cols"], m["W"]
    nF = len(faces)
    cen = pts[faces].mean(axis=1)
    if has_pot:
        rows = pot_rows(m["mask"] & ~green_mask(name))
        pot_top = min(rows)
        # 화분 입구 바로 위(윤곽 변 하나 높이)의 잔 조각도 화분에 붙입니다 (줄기가 화분에 닿는 자리)
        rim_a, rim_b = rows[pot_top]
    else:
        rows, pot_top, rim_a, rim_b = {}, 10 ** 9, 0, -1
    role = []
    for f in range(nF):
        r = face_role(cols[f])
        x, y = cen[f]
        if r != "leaf" and (y >= pot_top or (y >= pot_top - edge and rim_a <= x <= rim_b)):
            r = "pot"
        role.append(r)
    # 같은 종류 안에서도 색이 다른 면(짙은 초록과 연한 초록 등)은 따로 묶습니다: 밝기를 두 갈래로 (k-평균)
    tone = [0] * nF
    lum = cols @ np.array([0.299, 0.587, 0.114])
    for r in ("leaf", "flower"):
        idx = [f for f in range(nF) if role[f] == r]
        if len(idx) < 8:
            continue
        L = lum[idx]
        lo, hi = np.percentile(L, 20), np.percentile(L, 80)
        for _ in range(10):
            cut = (lo + hi) / 2
            if (L < cut).all() or (L >= cut).all():
                break
            lo, hi = L[L < cut].mean(), L[L >= cut].mean()
        if hi - lo > 25:  # 밝기 차이가 뚜렷할 때만 나눕니다
            for f in idx:
                tone[f] = int(lum[f] >= (lo + hi) / 2)
    # 면 이웃 (변을 나눠 가진 면)
    edge_faces = {}
    for f, t in enumerate(faces):
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            edge_faces.setdefault((min(a, b), max(a, b)), []).append(f)
    nb = [[] for _ in range(nF)]
    for e, fs in edge_faces.items():
        if len(fs) == 2:
            nb[fs[0]].append(fs[1])
            nb[fs[1]].append(fs[0])
    # 같은 종류끼리 덩어리로
    grp = [-1] * nF
    groups = []
    for f in range(nF):
        if grp[f] >= 0:
            continue
        gi = len(groups)
        q, grp[f], members = deque([f]), gi, []
        while q:
            c = q.popleft()
            members.append(c)
            for n in nb[c]:
                if grp[n] < 0 and role[n] == role[f] and tone[n] == tone[f]:
                    grp[n] = gi
                    q.append(n)
        groups.append({"role": role[f], "faces": members})

    def merge_pass():
        changed = False
        for gi, g in enumerate(groups):
            if not g["faces"] or g["role"] == "pot":
                continue
            touch, open_edges = {}, 0
            for f in g["faces"]:
                for n in nb[f]:
                    if grp[n] != gi:
                        touch[grp[n]] = touch.get(grp[n], 0) + 1
                open_edges += 3 - len(nb[f])
            if not touch:
                continue
            best = max(touch, key=touch.get)
            small = len(g["faces"]) < 4
            enclosed = touch[best] >= 0.7 * (sum(touch.values()) + open_edges) and len(g["faces"]) < len(groups[best]["faces"])
            if (small or enclosed) and groups[best]["role"] != "pot":
                for f in g["faces"]:
                    grp[f] = best
                groups[best]["faces"] += g["faces"]
                g["faces"] = []
                changed = True
        return changed

    while merge_pass():
        pass

    def edge_dist(fs, P):
        """덩어리 fs의 가장자리 변까지 점 P의 거리"""
        gset = set(fs)
        A, B = [], []
        for f in fs:
            t = faces[f]
            for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                if not any(o in gset and o != f for o in edge_faces[(min(a, b), max(a, b))]):
                    A.append(pts[a])
                    B.append(pts[b])
        A, B = np.array(A), np.array(B)
        AB = B - A
        L2 = np.maximum((AB ** 2).sum(1), 1e-9)
        t = np.clip(((P[:, None, :] - A[None]) * AB[None]).sum(2) / L2[None], 0, 1)
        return np.sqrt(((P[:, None, :] - (A[None] + t[..., None] * AB[None])) ** 2).sum(2)).min(1)

    # 겹쳐 그린 잎 판처럼 맞닿은 덩어리는 잘록한 곳(목)에서 나눕니다 (분수령 나누기)
    for gi in range(len(groups)):
        g = groups[gi]
        if g["role"] not in ("leaf", "flower") or len(g["faces"]) < 30:
            continue
        fs = g["faces"]
        D = dict(zip(fs, edge_dist(fs, cen[fs]).tolist()))
        lab, peak, parent = {}, [], []

        def root(i):
            while parent[i] != i:
                parent[i] = parent[parent[i]]
                i = parent[i]
            return i

        for f in sorted(fs, key=lambda f: -D[f]):
            ls = {root(lab[n]) for n in nb[f] if n in lab}
            if not ls:
                lab[f] = len(peak)
                peak.append(D[f])
                parent.append(len(parent))
                continue
            ls = sorted(ls, key=lambda i: -peak[i])
            lab[f] = ls[0]
            for o in ls[1:]:
                a, b = root(ls[0]), root(o)
                if a != b and D[f] > NECK * min(peak[a], peak[b]):
                    parent[b] = a  # 목이 넓으면 한 덩어리
        basins = {}
        for f in fs:
            basins.setdefault(root(lab[f]), []).append(f)
        if len(basins) < 2:
            continue
        parts = sorted(basins.values(), key=len, reverse=True)
        g["faces"] = parts[0]
        for part in parts[1:]:
            ni = len(groups)
            groups.append({"role": g["role"], "faces": part})
            for f in part:
                grp[f] = ni
    live = [g for g in groups if g["faces"]]
    # 화분 줄 안에만 있고 위의 식물과 이어지지 않은 조각(화분 아래 하늘색처럼 잎 색에 가까운 화분 무늬)은 화분입니다
    plant_faces = [f for f in range(nF) if groups[grp[f]]["role"] != "pot"]
    seen = set()
    pot_chips = 0
    for f0 in plant_faces:
        if f0 in seen:
            continue
        comp, q = [], deque([f0])
        seen.add(f0)
        while q:
            c = q.popleft()
            comp.append(c)
            for n_ in nb[c]:
                if n_ not in seen and groups[grp[n_]]["role"] != "pot":
                    seen.add(n_)
                    q.append(n_)
        if has_pot and min(cen[c][1] for c in comp) >= pot_top:
            for c in comp:
                g = groups[grp[c]]
                g["role"] = "pot" if all(cen[x][1] >= pot_top for x in g["faces"]) else g["role"]
            pot_chips += 1
    froles = [groups[grp[f]]["role"] for f in range(nF)]
    # 덩어리마다 비켜 둘 깊이 (큰 덩어리부터 황금비 순서로 앞뒤 번갈아)
    k = 0
    for g in sorted(live, key=lambda g: -len(g["faces"])):
        if g["role"] in ("leaf", "flower"):
            g["zc"] = LAYER * unit * (((k * 0.618034) % 1) * 2 - 1)
            k += 1
        else:
            g["zc"] = 0.0

    # 화분 입구 위로 솟은 꼭짓점은 입구 선으로 (화분 면과 함께 쓰는 꼭짓점만)
    Y = pts[:, 1].copy()
    pot_f = [f for f in range(nF) if froles[f] == "pot"]
    for f in pot_f:
        for v in faces[f]:
            if Y[v] < pot_top:
                Y[v] = pot_top
    P2 = np.stack([pts[:, 0], Y], 1)

    def tri_area(t):
        a, b, c = P2[t[0]], P2[t[1]], P2[t[2]]
        return ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2

    def orig_area(t):
        a, b, c = pts[t[0]], pts[t[1]], pts[t[2]]
        return ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2

    keep = [f for f in range(nF) if abs(tri_area(faces[f])) > 0.5]
    flipped = sum(1 for f in keep if np.sign(tri_area(faces[f])) != np.sign(orig_area(faces[f])))
    keep = [f for f in keep if np.sign(tri_area(faces[f])) == np.sign(orig_area(faces[f]))]  # 뒤집힌 면도 뺌 (옆면이 막음)
    dropped = nF - len(keep)

    # 화분 입구 띠의 회색 면(줄기 색이 섞인 조각)은 이웃한 테두리 면 색으로 합칩니다
    import colorsys

    def grayish(c):
        h_, s_, v_ = colorsys.rgb_to_hsv(*(np.array(c) / 255.0))
        return (s_ < RIM_GRAY_SAT and v_ < 0.8) or v_ < 0.3  # 회색이거나 줄기처럼 아주 어두운 면

    band = {f for f in range(nF) if froles[f] == "pot" and cen[f][1] < pot_top + RIM_BAND * unit}
    cols = cols.copy()
    todo = {f for f in band if grayish(cols[f])}
    rim_fixed = len(todo)
    for _ in range(20):
        if not todo:
            break
        for f in list(todo):
            ok = [cols[n] for n in nb[f] if froles[n] == "pot" and n not in todo]
            if ok:
                cols[f] = np.mean(ok, 0).round().astype(int)
                todo.discard(f)

    V3, F3, C3 = [], [], []  # 꼭짓점 [x, y, z], 면 [i, j, k], 면 색

    def solid(fs, zfront, zback, wall_color):
        """면 묶음 fs를 앞면, 뒷면, 옆면으로 닫힌 몸으로. zfront/zback: 꼭짓점 → 깊이"""
        vids = sorted({v for f in fs for v in faces[f]})
        fi = {v: len(V3) + 2 * i for i, v in enumerate(vids)}
        for v in vids:
            V3.append([P2[v][0], P2[v][1], zfront[v]])
            V3.append([P2[v][0], P2[v][1], zback[v]])
        cnt = {}
        for f in fs:
            t = faces[f]
            for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                cnt.setdefault((min(a, b), max(a, b)), []).append((f, a, b))
        for f in fs:
            a, b, c = faces[f]
            F3.append([fi[a], fi[b], fi[c]])
            F3.append([fi[c] + 1, fi[b] + 1, fi[a] + 1])
            C3.append(cols[f])
            C3.append(cols[f])
        walls = 0
        for key, lst in cnt.items():
            if len(lst) != 1:
                continue
            f, a, b = lst[0]
            col = wall_color(f, a, b)
            F3.append([fi[a], fi[a] + 1, fi[b] + 1])
            F3.append([fi[a], fi[b] + 1, fi[b]])
            C3.extend([col, col])
            walls += 1
        return walls

    # 화분: 줄마다 폭을 지름으로 한 원통. 반지름은 위아래로 고르게
    # (입구 턱처럼 폭이 갑자기 줄면 그 띠만 빛을 덜 받아 정면에서 어두운 줄이 생김)
    pot_keep = [f for f in keep if froles[f] == "pot"]
    pzf, pzb = {}, {}

    def pot_front(x, y):
        return 0.0

    if has_pot:
        ys_sorted = sorted(rows)
        rr, rc = [], []
        for y in range(pot_top, ys_sorted[-1] + 1):
            yy = y
            while yy not in rows:
                yy += 1
            a_, b_ = rows[yy]
            rr.append((b_ - a_) / 2 + 0.5)
            rc.append((a_ + b_) / 2)
        rr, rc = np.array(rr), np.array(rc)
        win = max(1, int(POT_SMOOTH * unit))
        rs = np.array([rr[max(0, i - win) : i + win + 1].mean() for i in range(len(rr))])

        def pot_front(x, y):
            """화분 앞면 깊이. 화분 줄 밖이면 None"""
            if y < pot_top or y > ys_sorted[-1]:
                return None
            i = int(round(y)) - pot_top
            R = rs[i]
            if abs(x - rc[i]) > R:
                return None
            return float(np.sqrt(R * R - (x - rc[i]) ** 2))

        for v in {v for f in pot_keep for v in faces[f]}:
            x, y = P2[v]
            i = int(round(min(max(y, pot_top), ys_sorted[-1]))) - pot_top
            R = max(rs[i], abs(x - rc[i]))
            z = float(np.sqrt(max(R * R - (x - rc[i]) ** 2, 0)))
            pzf[v], pzb[v] = z, -z

    # 식물 몸
    plant_f = [f for f in keep if froles[f] != "pot"]
    pot_edges = set()
    for f in pot_f:
        t = faces[f]
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            pot_edges.add((min(a, b), max(a, b)))
    cnt = {}
    for f in plant_f:
        t = faces[f]
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            cnt[(min(a, b), max(a, b))] = cnt.get((min(a, b), max(a, b)), 0) + 1
    # 윤곽 (화분에 닿은 변은 빼서 밑동이 가늘어지지 않게)
    sil = [e for e, n in cnt.items() if n == 1 and e not in pot_edges]
    vids = np.array(sorted({v for f in plant_f for v in faces[f]}))
    A = P2[[a for a, _ in sil]]
    B = P2[[b for _, b in sil]]
    AB = B - A
    L2 = np.maximum((AB ** 2).sum(1), 1e-9)
    Pv = P2[vids]
    tt = np.clip(((Pv[:, None, :] - A[None]) * AB[None]).sum(2) / L2[None], 0, 1)
    D = np.sqrt(((Pv[:, None, :] - (A[None] + tt[..., None] * AB[None])) ** 2).sum(2)).min(1)
    # 꼭짓점마다 둘레 면들의 설정을 평균
    acc = {v: np.zeros(4) for v in vids.tolist()}
    cntv = {v: 0 for v in vids.tolist()}
    vnb = {v: set() for v in vids.tolist()}
    for f in plant_f:
        r = ROLE[froles[f]]
        zg = groups[grp[f]]["zc"]
        a, b, c = faces[f]
        vnb[a] |= {b, c}
        vnb[b] |= {a, c}
        vnb[c] |= {a, b}
        for v in faces[f]:
            acc[v] += [r["edge"], r["cap"], r["reach"], zg]
            cntv[v] += 1
    half, zc = {}, {}
    for i, v in enumerate(vids.tolist()):
        e_, cap, reach, z = acc[v] / cntv[v]
        half[v] = e_ * unit * (1 if has_pot else PIECE_EDGE) + cap * unit * (1 - np.exp(-D[i] / (reach * unit)))
        zc[v] = z
    # 화분 앞을 가리는 잎(그림에서 화분 위에 그려진 잎)은 화분 앞면보다 앞에 둡니다.
    # 그 자리를 붙잡아 두고 이웃끼리 고르면, 잎이 줄기 쪽에서 화분 앞으로 비탈져 내려옵니다.
    need = {}
    drape = {v for f in plant_f if froles[f] in ("leaf", "flower") for v in faces[f]}  # 줄기 밑동은 화분 안으로 그대로
    for v in zc:
        if v not in drape or P2[v][1] < pot_top + OVER_POT_FROM * unit:
            continue
        zp = pot_front(*P2[v]) if has_pot else None
        if zp is not None and zp > 0:
            need[v] = zp + half[v] + OVER_POT * unit
    for _ in range(SMOOTH + (3 * SMOOTH if need else 0)):
        zc = {v: 0.5 * zc[v] + 0.5 * np.mean([zc[n] for n in vnb[v]]) if vnb[v] else zc[v] for v in zc}
        for v, z in need.items():
            zc[v] = max(zc[v], z)
    zf = {v: zc[v] + half[v] for v in zc}
    zb = {v: zc[v] - half[v] for v in zc}
    walls_plant = solid(plant_f, zf, zb, lambda f, a, b: cols[f])

    walls_pot = 0
    if has_pot:
        near_top = [f for f in pot_keep if cen[f][1] < pot_top + 30 * unit]
        lid = np.array(tuple(int(c * LID_SHADE) for c in np.mean([cols[f] for f in near_top], 0)) if near_top else (90, 90, 90))

        def pot_wall(f, a, b):
            return lid if max(P2[a][1], P2[b][1]) <= pot_top + 4 * unit else cols[f]

        walls_pot = solid(pot_keep, pzf, pzb, pot_wall)
        bottom = max(rows)
        a_, b_ = rows[bottom]
        origin = [round(float((a_ + b_) / 2), 1), int(bottom)]
    else:
        origin = [W / 2, m["H"] / 2]  # 조각 그림은 가운데가 기준점

    out = {
        "name": name,
        "size": [W, m["H"]],
        "origin": origin,
        "v": [round(float(x), 1) for p3 in V3 for x in p3],
        "f": [int(i) for t in F3 for i in t],
        "c": [int(x) for c in C3 for x in c],
    }
    os.makedirs(MESH_OUT, exist_ok=True)
    with open(MESH_OUT + name + ".json", "w") as fp:
        json.dump(out, fp, separators=(",", ":"))
    counts = {}
    for g in live:
        counts[g["role"]] = counts.get(g["role"], 0) + 1
    counts.update({"pot_chips": pot_chips, "rim_recolored": rim_fixed, "dropped": dropped, "flipped": flipped, "over_pot": len(need), "walls": walls_plant + walls_pot, "tris": len(F3)})
    return nF, counts


# 전부 만들 때 건너뛸 그림 (손으로 고친 면 데이터를 덮어쓰지 않으려고). 지금은 없음.
# 몬스테라는 손으로 만든 시험판(garden-lowpoly.html)과 견줘 봤는데, 시험판은 정면에서 잎 자리가 그림과 달라서
# 자동 방식을 씁니다.
HAND_MADE = set()


def mesh_main(names):
    names = names or sorted(f[:-4] for f in os.listdir(SRC) if f.endswith(".png") and f[:-4] not in HAND_MADE)
    for name in names:
        w = Image.open(SRC + name + ".png").width
        grid, edge = LOWPOLY_FINER.get(name, (LOWPOLY["grid"], LOWPOLY["edge"]))
        piece = w < 400
        # 2번(평면)과 똑같은 면을 쓰도록 같은 크기 계산
        k = w / PIECE_SHOWN_PX if piece else w / 800
        unit = w / PIECE_SHOWN_PX if piece else w / 800
        nF, counts = mesh3d(name, grid * k, edge * k, unit, has_pot=not piece)
        print(name, "faces", nF, counts, file=sys.stderr)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "images":
        images_main(sys.argv[2:])
    elif len(sys.argv) > 1 and sys.argv[1] == "mesh":
        mesh_main(sys.argv[2:])
    else:
        main()
