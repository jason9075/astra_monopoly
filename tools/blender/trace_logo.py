"""Trace a flat single-colour logo bitmap into smooth closed outlines (JSON) for Blender.

    python3 tools/blender/trace_logo.py config/brand/astra_logo_src.jpg tools/blender/astra_logo_contours.json

No potrace needed: upscale -> threshold -> walk pixel-boundary edges into loops ->
smooth (moving average) -> simplify (Douglas-Peucker). Outer loops and holes are both
emitted; Blender's 2D curve fill resolves holes by even-odd.
"""
import json
import sys

import numpy as np
from PIL import Image

UPSCALE = 4
THRESH = 170          # luminance below this counts as "ink"
SMOOTH_WIN = 7        # moving-average window (in upscaled pixel steps)
DP_EPS = 0.9          # simplification tolerance (upscaled pixels)
MIN_AREA = 60         # drop specks (upscaled px^2)


def load_mask(path):
    im = Image.open(path).convert("L")
    im = im.resize((im.width * UPSCALE, im.height * UPSCALE), Image.LANCZOS)
    a = np.asarray(im)
    m = a < THRESH
    ys, xs = np.nonzero(m)
    y0, y1, x0, x1 = ys.min() - 2, ys.max() + 3, xs.min() - 2, xs.max() + 3
    return m[y0:y1, x0:x1]


def boundary_edges(m):
    """Directed edges between pixel corners, inside region kept on the right (y-down)."""
    h, w = m.shape
    p = np.pad(m, 1)
    edges = {}

    def add(a, b):
        edges.setdefault(a, []).append(b)

    ins = np.argwhere(m)
    for i, j in ins:
        pi, pj = i + 1, j + 1
        if not p[pi - 1, pj]:
            add((j, i), (j + 1, i))
        if not p[pi, pj + 1]:
            add((j + 1, i), (j + 1, i + 1))
        if not p[pi + 1, pj]:
            add((j + 1, i + 1), (j, i + 1))
        if not p[pi, pj - 1]:
            add((j, i + 1), (j, i))
    return edges


def chain(edges):
    loops = []
    while edges:
        start = next(iter(edges))
        loop = [start]
        cur = start
        prev_dir = None
        while True:
            outs = edges[cur]
            if len(outs) == 1 or prev_dir is None:
                nxt = outs.pop(0)
            else:
                # saddle: take the sharpest right turn so diagonal pixels don't merge
                def turn(n):
                    d = (n[0] - cur[0], n[1] - cur[1])
                    return prev_dir[0] * d[1] - prev_dir[1] * d[0]
                outs.sort(key=turn, reverse=True)
                nxt = outs.pop(0)
            if not outs:
                del edges[cur]
            prev_dir = (nxt[0] - cur[0], nxt[1] - cur[1])
            cur = nxt
            if cur == start:
                break
            loop.append(cur)
        loops.append(np.array(loop, dtype=float))
    return loops


def area(pts):
    x, y = pts[:, 0], pts[:, 1]
    return 0.5 * float(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1)))


def smooth(pts, win):
    n = len(pts)
    if n < win * 2:
        return pts
    k = np.ones(win) / win
    ext = np.concatenate([pts[-win:], pts, pts[:win]])
    out = np.stack([np.convolve(ext[:, d], k, mode="same") for d in range(2)], axis=1)
    return out[win:win + n]


def dp(pts, eps):
    if len(pts) < 3:
        return pts
    a, b = pts[0], pts[-1]
    ab = b - a
    L = np.hypot(*ab) or 1e-9
    d = np.abs(ab[0] * (pts[:, 1] - a[1]) - ab[1] * (pts[:, 0] - a[0])) / L
    i = int(np.argmax(d))
    if d[i] > eps:
        return np.vstack([dp(pts[: i + 1], eps)[:-1], dp(pts[i:], eps)])
    return np.vstack([a, b])


def simplify_closed(pts, eps):
    # split the ring at its farthest point pair so DP works on two open polylines
    i = int(np.argmax(np.hypot(*(pts - pts[0]).T)))
    a = dp(pts[: i + 1], eps)
    b = dp(np.vstack([pts[i:], pts[:1]]), eps)
    return np.vstack([a[:-1], b[:-1]])


def main(src, dst):
    m = load_mask(src)
    loops = [l for l in chain(boundary_edges(m)) if abs(area(l)) >= MIN_AREA]
    out = []
    for l in loops:
        s = simplify_closed(smooth(l, SMOOTH_WIN), DP_EPS)
        out.append(s)
    allp = np.vstack(out)
    minx, maxx = allp[:, 0].min(), allp[:, 0].max()
    miny, maxy = allp[:, 1].min(), allp[:, 1].max()
    H = maxy - miny
    norm = [[[round((x - (minx + maxx) / 2) / H, 4), round((maxy - y) / H, 4)] for x, y in l] for l in out]
    json.dump({"width": round((maxx - minx) / H, 4), "height": 1.0, "loops": norm}, open(dst, "w"))
    print(f"[trace] {len(norm)} loops, {sum(len(l) for l in norm)} points, aspect {(maxx - minx) / H:.2f} -> {dst}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
