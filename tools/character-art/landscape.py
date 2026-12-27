"""Zaggle's alpine title screen. Run from the repo root with Pillow."""

import math
from random import Random
from PIL import Image, ImageDraw, ImageColor


def mix(a, b, t):
    return tuple(round(x * (1 - t) + y * t) for x, y in zip(a, b))


def rgb(color):
    return ImageColor.getrgb(color)


def draw_scene(width, height, filename):
    rng = Random(40)
    rand, pick = rng.randint, rng.choice
    im = Image.new("RGB", (width, height))
    d = ImageDraw.Draw(im)
    line, box, dot = d.line, d.rectangle, d.point
    w, h = width, height
    mobile = w < h
    horizon = int(h * 0.71)

    def gradient(stops):
        for (a, c), (b, e) in zip(stops, stops[1:]):
            for y in range(a, b):
                line((0, y, w, y), mix(rgb(c), rgb(e), (y - a) / (b - a)))

    def glow(x, y, r, color, intensity):
        tint = rgb(color)
        for j in range(max(0, y - r), min(h, y + r + 1)):
            for i in range(max(0, x - r), min(w, x + r + 1)):
                k = max(0, 1 - math.hypot(i - x, j - y) / r)
                if k:
                    dot((i, j), mix(im.getpixel((i, j)), tint, k * k * intensity))

    def star(x, y, s, color):
        line((x - s, y, x + s, y), color)
        line((x, y - s - 1, x, y + s + 1), color)
        if s > 1:
            box((x - 1, y - 1, x + 1, y + 1), color)
        dot((x, y), "#fffadd")

    gradient(
        [
            (0, "#100f30"),
            (int(h * 0.22), "#252061"),
            (int(h * 0.39), "#49398c"),
            (int(h * 0.51), "#9260bd"),
            (int(h * 0.59), "#ff939e"),
            (horizon, "#ffcb96"),
        ]
    )
    for _ in range(w):
        x, y = rand(0, w), rand(0, int(h * 0.5))
        if abs(x - w / 2) < w * 0.21 and rng.random() < 0.68:
            continue
        color = pick(["#9185d2", "#b0ace2", "#ffcfbc", "#f8e7d7", "#aaa4fc"])
        if rand(1, 14) == 1:
            glow(x, y, 7, color, 0.45)
            star(x, y, pick([1, 1, 2]), color)
        else:
            dot((x, y), mix(im.getpixel((x % w, y)), rgb(color), rng.uniform(0.24, 0.85)))
    for x, y in [
        (int(w * 0.78), int(h * 0.185)),
        (int(w * 0.72), int(h * 0.216)),
        (int(w * 0.24), int(h * 0.325)),
    ]:
        for i in range(rand(14, 25)):
            dot((x + i, y - i // 2), mix(rgb("#ffe7cc"), im.getpixel((x + i, y - i // 2)), i / 26))
        star(x, y, 1, "#ffedc2")

    # Crescent moon
    x, y, r = (24, 38, 10) if mobile else (int(w * 0.165), int(h * 0.23), 16)
    glow(x, y, r * 5, "#ffcfce", 0.32)
    glow(x, y, r * 2, "#ffb778", 0.45)
    for j in range(-r, r + 1):
        for i in range(-r, r + 1):
            if math.hypot(i, j) <= r and math.hypot(i - r * 0.42, j + r * 0.32) > r * 0.87:
                dot((x + i, y + j), "#ffd281" if j > r * 0.6 else "#fff1b2")

    # Long, stepped clouds with a sunset rim.
    def cloud(x, y, size, base, lit, shade):
        spans = []
        for _ in range(16):
            offset = rand(-size, size)
            radius = max(2, int((size - abs(offset) * 0.8) * rng.uniform(0.15, 0.48)))
            spans.append((offset, radius))
        for i in range(-size * 2, size * 2):
            rise = int(
                max([0] + [math.sqrt(r * r - (i - o) ** 2) * 0.84 for o, r in spans if abs(i - o) < r])
            )
            if not rise:
                continue
            line((x + i, y - rise, x + i, y), base)
            if rise > 4:
                line((x + i, y - rise, x + i, y - rise + 1), shade)
            line((x + i, y - rise // 4, x + i, y), lit)
        for _ in range(11):
            i, j = rand(-size * 2, size * 2), rand(-1, 5)
            line((x + i, y + j, x + i + rand(2, size), y + j), pick([base, lit]))

    for i, (base, lit, shade) in enumerate(
        [
            ("#4c398e", "#7650a9", "#45368a"),
            ("#9e5cb5", "#e989b2", "#9258b0"),
            ("#e77eae", "#ffb893", "#cf6cb1"),
        ]
    ):
        for side in [0, w]:
            for _ in range(4):
                x = side + rand(0, int(w * 0.29)) * (1 if not side else -1)
                cloud(
                    x,
                    int(h * (0.36 + i * 0.13)) + rand(-10, 9),
                    rand(11, 26 if mobile else 46),
                    base,
                    lit,
                    shade,
                )

    def contour(nodes, noise):
        levels = []
        for (a, b), (c, e) in zip(nodes, nodes[1:]):
            start, end = round(w * a), round(w * c)
            for i in range(start, end):
                t = (i - start) / (end - start)
                levels.append(
                    int(
                        h * (b * (1 - t) + e * t)
                        + noise * (math.sin(0.44 * i) + math.sin(0.15 * i) + rng.uniform(-0.9, 0.9))
                    )
                )
        return levels

    # Distant ridge, then the facets of the taller peaks.
    for layer, (nodes, base, light, cap, mist) in enumerate(
        [
            (
                [
                    (0, 0.55),
                    (0.12, 0.61),
                    (0.24, 0.50),
                    (0.31, 0.59),
                    (0.46, 0.57),
                    (0.59, 0.62),
                    (0.75, 0.52),
                    (0.89, 0.61),
                    (1, 0.55),
                ],
                "#a361ab",
                "#bf70af",
                "#ffadbc",
                "#ffaf94",
            ),
            (
                [
                    (0, 0.57),
                    (0.08, 0.45),
                    (0.17, 0.57),
                    (0.20, 0.555),
                    (0.27, 0.63),
                    (0.48, 0.69),
                    (0.68, 0.645),
                    (0.78, 0.56),
                    (0.81, 0.57),
                    (0.88, 0.46),
                    (1, 0.6),
                ],
                "#4c3888",
                "#8351ae",
                "#d88abe",
                "#ad63b0",
            ),
        ]
    ):
        levels = contour(nodes, 1.2)
        for x, top in enumerate(levels):
            facet = levels[max(0, x - 6)] < top if x < w / 2 else levels[min(w - 1, x + 6)] < top
            depth = rand(0, 4) + round(5 * math.sin(x * 0.35) + 7 * math.cos(x * 0.19))
            for j in range(top, horizon):
                dy = j - top
                color = light if facet and dy < depth + 8 else base
                if dy < depth * 0.52 and top < h * 0.535:
                    color = cap if facet else light
                dot(
                    (x, j),
                    mix(
                        rgb(color),
                        rgb(mist),
                        min(0.97, max(0, (j / h - 0.53) * 5)) if not layer else min(0.95, dy / 45),
                    ),
                )

    def pine(x, y, size, color, rim=None):
        box((x - size // 42, y - size, x + size // 42, y), color)
        for k in range(2, size * 9 // 10):
            rad = int((k * 0.21 + 1) * (0.6 + (k % max(2, size // 8)) / max(2, size // 8) * 0.65))
            left = x - rad + rand(-1, 1)
            right = x + rad + rand(-1, 1)
            line((left, y - size + k, right, y - size + k), color)
            if rim and rand(0, 2) == 0:
                dot((right if x < w / 2 else left, y - size + k), rim)

    for i, (base, depth) in enumerate([("#51358a", 0.17), ("#31276b", 0.12), ("#211d50", 0.08)]):
        for x in range(w):
            t = abs(x - w / 2) * 2 / w
            y = (
                horizon
                - int(h * depth * t**1.5 + math.sin(0.05 * x + i * 2) * 3 + math.cos(0.07 * x) * 2 + 4)
                + i * 2
            )
            line((x, y, x, horizon), base)
            if rand(0, 2) == 0:
                pine(x, y + 1, rand(3, 7 + i * 4), base)

    # Lake, reflected treeline and ripples.
    gradient([(horizon, "#ffa1a3"), (horizon + 18, "#935bac"), (horizon + 55, "#413884"), (h, "#17183f")])
    for y in range(horizon, h):
        depth = y - horizon
        for x in range(w):
            src = im.getpixel((x, max(0, horizon - 1 - int(depth * 0.73) - rand(0, 2))))
            dot((x, y), mix(im.getpixel((x, y)), src, max(0.16, 0.73 - depth * 0.014)))
        for _ in range(w // 16):
            x = rand(0, w - 1)
            t = abs(x / w - 0.5) * 1.65
            light = pick(["#ffc792", "#ff99b3", "#ef78b1"]) if t < 0.55 else "#a688e1"
            line((x, y, x + rand(1, 10), y), mix(im.getpixel((x, y)), rgb(light), rng.uniform(0.04, 0.55)))

    # A small lit cabin across the water.
    def cabin(x, y):
        for i in range(3):
            box((x + 8 + i, y - 20 - i * 3, x + 11 + i * 2, y - 19 - i * 3), "#8062ac")
        box((x + 7, y - 18, x + 10, y - 7), "#261642")
        box((x - 10, y - 9, x + 12, y), "#3c224c")
        d.polygon([(x - 5, y - 18), (x + 8, y - 18), (x + 16, y - 8), (x + 4, y - 8)], "#291842")
        for j in range(2, 10, 3):
            line((x - 4 + j, y - 18 + j, x + 8 + j, y - 18 + j), "#532452")
        d.polygon([(x - 11, y - 8), (x - 4, y - 17), (x + 4, y - 8)], "#633053")
        line((x - 13, y - 7, x - 4, y - 18, x + 5, y - 7), "#ff946a", 2)
        line((x - 4, y - 18, x + 8, y - 18, x + 16, y - 8), "#ffa662")
        line((x - 12, y, x + 14, y), "#1c1534", 2)
        for i in (-8, -3, 6, 10):
            box((x + i, y - 6, x + i + 1, y - 3), "#ffdc72")
            glow(x + i, y - 4, 7, "#ff833b", 0.6)
        for i in range(13):
            j = y + 4 + rand(0, 17)
            a = x + rand(-7, 7)
            line((a, j, a + rand(1, 4), j), pick(["#fc9a5c", "#cc6381", "#f9bb78"]))

    for side in (0, 1):
        for i in range(int(w * 0.29)):
            x = w - i - 1 if side else i
            y = horizon + 10 - int(i * 0.047)
            line((x, y - 2, x, y + rand(0, 2)), "#171633")
            if i < w * 0.2 and rand(0, 4) == 0:
                pine(x, y - 1, rand(9, 34), "#19183d")
    if not mobile:
        cabin(int(w * 0.20), horizon + 4)

    for side in (0, 1):

        def at(i):
            return w - i - 1 if side else i

        for i in range(int(w * 0.24)):
            y = horizon + int(h * 0.061 + i * 0.21)
            line((at(i), y, at(i), h), "#12132f")
            if rand(0, 7) == 1:
                pine(at(i), y, rand(10, 28) + int(65 * (1 - i / (w * 0.24)) ** 2), "#12132f", "#4b3273")
        for f, s in [(0.008, 0.4), (0.065, 0.255), (0.12, 0.19), (0.145, 0.128)]:
            pine(at(round(w * f)), int(h * 0.9), int(h * s * rng.uniform(0.91, 1.23)), "#0e1028", "#36235d")

    # Flowered banks
    ground = contour(
        [
            (0, 0.81),
            (0.12, 0.865),
            (0.22, 0.914),
            (0.4, 0.975),
            (0.62, 0.99),
            (0.81, 0.91),
            (0.95, 0.83),
            (1, 0.8),
        ],
        1.0,
    )
    for x, y in enumerate(ground):
        line((x, y, x, h), "#0c0e25")
        for _ in range(3):
            i, j = x + rand(-3, 3), y + rand(-2, 7)
            line((i, j, i + rand(0, 3), j), pick(["#322360", "#241b46", "#453073", "#191638"]))
    for _ in range(w * 2):
        x = rand(0, w - 1)
        y = ground[x] + rand(0, 19)
        off = rand(-3, 3)
        line((x, y, x + off, y - rand(1, 6)), pick(["#0e1028", "#241a43", "#46307c"]))
        if rand(0, 16) == 1:
            col = pick(["#ffad72", "#ec66b4", "#907afa"])
            box((x, y - 5, x + 1, y - 4), col)
            dot((x + 1, y - 5), "#ffdb9b")
    for _ in range(w // 5):
        x = rand(0, w - 1)
        y = ground[x] - rand(1, 42)
        if abs(x / w - 0.5) < 0.29:
            continue
        glow(x, y, 5, "#ff9245", 0.64)
        dot((x, y), "#ffeaa3")
    im.save("frontend/public/" + filename + ".png", optimize=True)


if __name__ == "__main__":
    draw_scene(560, 320, "valley")
    draw_scene(200, 400, "valley-mobile")
