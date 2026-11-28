"""VaquaH logo kit v1.0 - Louvre mark + Vane assistant.

All geometry is hand-built on a 100x100 grid (shapely); the wordmark is Manrope Bold outlines (fontTools + HarfBuzz).
PNGs and the PDF are rendered by render.cjs (Playwright Chromium).

    pip install shapely fonttools uharfbuzz pillow
    python3 build.py          # needs node + playwright; downloads fonts into fonts/ (git-ignored)
"""
import io, json, math, os, shutil, subprocess, urllib.request
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union
from shapely import affinity
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen
from PIL import Image
import uharfbuzz as hb

KIT = os.path.dirname(os.path.abspath(__file__))
TMP = os.path.join(KIT, ".build")
Q = 64
NAME, TAGLINE, SITE = "VaquaH", "AC sales and service, Vadodara", "www.vaquah.in"

# ---------------------------------------------------------------- colours
INK, PAPER, WARM, LINE, MUTE = "#111A1F", "#F2F4F3", "#F6F4EF", "#DCD8CF", "#4C5960"
COOL, COOL_DEEP, COOL_D, COOL_TINT = "#0A7EA8", "#075E7E", "#6FCBEA", "#E8F3F7"
COOL_TINT_D, DISC_D, MIST = "#16303A", "#1C262C", "#9AA7AD"   # dark assistant surface, dark disc, muted on ink
PALETTE = [  # name, hex, role
    ("Ink", INK, "Logo, primary buttons, text, theme colour"), ("Paper", PAPER, "Assistant disc, cards, logo on dark"),
    ("Warm paper", WARM, "Site background, social backgrounds"), ("Line", LINE, "Borders and dividers on warm paper"),
    ("Mute", MUTE, "Secondary text, tagline"), ("Cool", COOL, "Accent: the open vane, the assistant, links"),
    ("Cool deep", COOL_DEEP, "Accent hover and pressed"), ("Cool on dark", COOL_D, "Accent on ink"),
    ("Cool tint", COOL_TINT, "Assistant message surface (dark: " + COOL_TINT_D + ")"),
]

# ---------------------------------------------------------------- geometry
def disc(cx, cy, r):
    return Point(cx, cy).buffer(r, quad_segs=Q)

def rbox(x0, y0, x1, y1, r):
    return box(x0 + r, y0 + r, x1 - r, y1 - r).buffer(r, quad_segs=Q)

def num(v):
    s = f"{v:.2f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s

def d(geom):
    out = []
    g = geom.simplify(0.02)
    for p in getattr(g, "geoms", [g]):
        for ring in [p.exterior, *p.interiors]:
            out.append("M" + " ".join(f"{num(x)} {num(y)}" for x, y in list(ring.coords)[:-1]) + "Z")
    return "".join(out)

# Louvre measurements, relative to the centre of the q's disc. The small-size set is drawn on a 14 px grid
# (1 px = 100/14 units): every slot, slat and the vane land on whole pixels when the mark is 14, 28 or 42 px.
U = 100 / 14
LOUVRE = {
    "regular": dict(R=42, counter=14, shoulder=21, slat=(26, 33), vane=(38, 45, 49), tilt=7),
    "small": dict(R=6 * U, counter=2 * U, shoulder=3 * U, slat=(4 * U, 5 * U), vane=(6 * U, 7 * U, 8 * U), tilt=1 * U),
}

def louvre_raw(small=False):
    """Invaq's q skeleton (3 quarter discs + a square quadrant around a round counter, centre 50,50).
    The square quadrant is cut short and continues as an AC louvre: a slot, one slat, and a last vane tilted
    open in Cool. Small-size variant: wider slots and a thicker vane, snapped to whole pixels."""
    m = LOUVRE["small" if small else "regular"]
    R, c, x1 = m["R"], m["counter"], 50 + m["R"]
    body = disc(50, 50, R).difference(box(50, 50, 100, 100)).union(box(50, 50, x1, 50 + m["shoulder"]))
    body = body.difference(disc(50, 50, c))
    slat = box(50, 50 + m["slat"][0], x1, 50 + m["slat"][1])
    top, right, low = (50 + v for v in m["vane"])
    vane = Polygon([(50, top), (x1, top), (x1, right), (50 + m["tilt"], low)])   # hinged at the top, bottom edge swung out
    return [(body.union(slat), "body"), (vane, "vane")]

def offset(small=False):
    """Translation that centres the mark on the 100 grid (by its bounding box; checked optically, see README)."""
    if small:                                  # 14 px grid: disc 1..13 px wide, 0..14 px tall incl. the vane
        return 0, 6 * U - 50
    x0, y0, x1, y1 = unary_union([g for g, _ in louvre_raw()]).bounds
    return 50 - (x0 + x1) / 2, 50 - (y0 + y1) / 2

def louvre(small=False):
    dx, dy = offset(small)
    return [(affinity.translate(g, dx, dy), r) for g, r in louvre_raw(small)]

VANE_SCALE = 1.2   # the approved concept's vanes, enlarged about the centre so they hold the disc
VANE_GRID = {      # small sizes: (grid px, vane height, gap, top row, widths idle/listening, widths speaking, listening reach)
    24: (24, 2, 1, 8, (12, 8, 4), (8, 12, 6), 2),
    32: (32, 3, 1, 11, (16, 10, 6), (10, 16, 8), 3),
}

def vane_assistant(state="idle", small=False):
    """Vane: the louvre's slats on their own, stepping down like air leaving a split unit.
    listening: the middle vane reaches out; speaking: lengths vary like a level meter; thinking: three dots.
    small: False, or a pixel grid (24 or 32) on which every vane edge lands on a whole pixel."""
    if small is True:
        small = 24
    if state == "thinking":
        r, step = (6.5, 16) if small else (5 * VANE_SCALE, 14 * VANE_SCALE)
        return [(disc(50 + (i - 1) * step, 50, r), f"dot{i}") for i in range(3)]
    out = []
    if small:
        n, h, g, y0, widths, speak, reach = VANE_GRID[small]
        u = 100 / n
        for i, w in enumerate(speak if state == "speaking" else widths):
            y = y0 + i * (h + g)
            x0, x1 = n / 2 - w / 2, n / 2 + w / 2 + (reach if state == "listening" and i == 1 else 0)
            out.append((rbox(x0 * u, y * u, x1 * u, (y + h) * u, h * u / 2), "vane"))
        return out
    S = VANE_SCALE
    widths = (30, 44, 20) if state == "speaking" else (40, 28, 16)
    for i, w in enumerate(widths):
        y = 50 + (-16 + i * 12) * S
        x0, x1 = 50 - w * S / 2, 50 + w * S / 2 + (8 * S if state == "listening" and i == 1 else 0)
        out.append((rbox(x0, y, x1, y + 8 * S, 4 * S), "vane"))
    return out

# ---------------------------------------------------------------- type
FONT_SRC = {"Manrope.ttf": "manrope/Manrope%5Bwght%5D.ttf", "Inter.ttf": "inter/Inter%5Bopsz,wght%5D.ttf",
            "Newsreader.ttf": "newsreader/Newsreader%5Bopsz,wght%5D.ttf"}
FONT_DIR = os.path.join(KIT, "fonts")
_fc = {}

def ensure_fonts():
    os.makedirs(FONT_DIR, exist_ok=True)
    for name, src in FONT_SRC.items():
        p = os.path.join(FONT_DIR, name)
        if not os.path.exists(p):
            urllib.request.urlretrieve("https://raw.githubusercontent.com/google/fonts/main/ofl/" + src, p)

def _font(name, wght):
    if (name, wght) not in _fc:
        axes = {"wght": wght}
        if name == "Inter.ttf":
            axes["opsz"] = 32
        if name == "Newsreader.ttf":
            axes["opsz"] = 36
        f = instantiateVariableFont(TTFont(os.path.join(FONT_DIR, name)), axes)
        b = io.BytesIO(); f.save(b)
        _fc[(name, wght)] = (TTFont(io.BytesIO(b.getvalue())), b.getvalue())
    return _fc[(name, wght)]

def shape(s, cap, x0, base, wght=700, font="Manrope.ttf", track=0.0):
    """Outline `s` with cap height `cap`; returns (path d, advance width, ink bounds)."""
    f, data = _font(font, wght)
    buf = hb.Buffer(); buf.add_str(s); buf.guess_segment_properties()
    hb.shape(hb.Font(hb.Face(hb.Blob(data))), buf, {"kern": True, "liga": True})
    gs, order, k = f.getGlyphSet(), f.getGlyphOrder(), cap / f["OS/2"].sCapHeight
    x, out, items, bp = 0, [], list(zip(buf.glyph_infos, buf.glyph_positions)), BoundsPen(gs)
    for i, (gi, gp) in enumerate(items):
        pen = SVGPathPen(gs, ntos=num)
        t = (k, 0, 0, -k, x0 + (x + gp.x_offset) * k, base - gp.y_offset * k)
        gs[order[gi.codepoint]].draw(TransformPen(pen, t))
        gs[order[gi.codepoint]].draw(TransformPen(bp, t))
        out.append(pen.getCommands())
        x += gp.x_advance + (track * f["head"].unitsPerEm if i < len(items) - 1 else 0)
    return "".join(out), x * k, bp.bounds

def text(s, cap, x0, base, **kw):
    dd, w, _ = shape(s, cap, x0, base, **kw)
    return dd, w

def text_c(s, cap, cx, base, **kw):
    _, w = text(s, cap, 0, base, **kw)
    return text(s, cap, cx - w / 2, base, **kw)[0]

# ---------------------------------------------------------------- svg
def svg(vb, body, label=NAME):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-label="{label}">{body}</svg>'

def P(geom, fill):
    return f'<path fill="{fill}" fill-rule="evenodd" d="{d(geom)}"/>'

def mark_body(body_c, vane_c, small=False, tf=""):
    g = "".join(P(geom, body_c if role == "body" else vane_c) for geom, role in louvre(small))
    return f'<g transform="{tf}">{g}</g>' if tf else g

MARKS = {  # file stem: (body, vane, small)
    "mark-two-tone": (INK, COOL, False), "mark-ink": (INK, INK, False), "mark-cool": (COOL, COOL, False),
    "mark-white": ("#FFFFFF", "#FFFFFF", False), "mark-on-dark": (PAPER, COOL_D, False), "mark-small-size": (INK, COOL, True),
}
CAP, GAP, TRACK = 40, 24, -0.01

def wordmark(ink, x0, base, cap=CAP):
    """'VaquaH' in Manrope Bold, outlined. x0 is where the V's ink starts (side bearing removed)."""
    _, _, (bx0, _, _, _) = shape(NAME, cap, 0, base, track=TRACK)
    wd, _, (ix0, iy0, ix1, iy1) = shape(NAME, cap, x0 - bx0, base, track=TRACK)
    return f'<path fill="{ink}" d="{wd}"/>', ix1 - ix0, iy1 - base   # body, ink width, descender depth

MX0, MX1 = 8, 92   # mark ink spans x 8..92 on its grid

def lockup(kind, dark=False):
    """Returns (w, h, body). kind: horizontal | stacked | wordmark. 8-unit margins all round."""
    ink = PAPER if dark else INK
    b, f = (PAPER, COOL_D) if dark else (INK, COOL)
    if kind == "horizontal":
        wm, ww, _ = wordmark(ink, MX1 + GAP, 50 + CAP / 2)
        return MX1 + GAP + ww + 8, 100, mark_body(b, f) + wm
    _, ww, desc = wordmark(ink, 0, 0)
    if kind == "wordmark":
        wm, _, _ = wordmark(ink, 8, 8 + CAP)
        return ww + 16, CAP + desc + 16, wm
    W = max(100, ww + 16)
    _, my0, _, my1 = unary_union([g for g, _ in louvre()]).bounds
    base = my1 + 18 + CAP
    wm, _, _ = wordmark(ink, (W - ww) / 2, base)
    return W, base + desc + 8, mark_body(b, f, tf=f"translate({num((W - 100) / 2)} 0)") + wm

def nest(x, y, w, h, vbw, vbh, body):
    return f'<svg x="{num(x)}" y="{num(y)}" width="{num(w)}" height="{num(h)}" viewBox="0 0 {num(vbw)} {num(vbh)}">{body}</svg>'

def icon_tile(size, rx_ratio=0.0, mark_ratio=0.56, small=False, bg=INK):
    m = size * mark_ratio
    rx = f' rx="{num(size * rx_ratio)}"' if rx_ratio else ""
    return svg(f"0 0 {size} {size}", f'<rect width="{size}" height="{size}"{rx} fill="{bg}"/>'
               + nest((size - m) / 2, (size - m) / 2, m, m, 100, 100, mark_body(PAPER, COOL_D, small)))

def favicon_tile(n):
    """Small-size mark at 14/16 of the tile: whole-pixel offset, so its 14 px grid lands on real pixels."""
    return icon_tile(n, 0.22, 14 / 16, small=True)

VANE_C = {"light": dict(disc=PAPER, vane=COOL), "dark": dict(disc=DISC_D, vane=COOL_D)}
ALPHA = {"dot0": .35, "dot1": .65, "dot2": 1}

def vane_svg(mode="light", state="idle", small=False, with_disc=True):
    c = VANE_C[mode]
    parts = []
    for g, role in vane_assistant(state, small):
        a = f' fill-opacity="{ALPHA[role]}"' if role in ALPHA else ""
        parts.append(f'<path fill="{c["vane"]}"{a} d="{d(g)}"/>')
    bg = f'<circle cx="50" cy="50" r="50" fill="{c["disc"]}"/>' if with_disc else ""
    return svg("0 0 100 100", bg + "".join(parts), f"Vane, the VaquaH assistant ({state})")

# ---------------------------------------------------------------- outputs
JOBS = []

def out(rel, content=None):
    p = os.path.join(KIT, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    if content is not None:
        with open(p, "w") as fh:
            fh.write(content)
    return p

def png(rel, svg_markup, w, h):
    JOBS.append(dict(svg=svg_markup, out=out(rel), w=round(w), h=round(h)))

def longest(w, h, L):
    return (L, L * h / w) if w >= h else (L * w / h, L)

def build_logo():
    for stem, (b, f, small) in MARKS.items():
        s = svg("0 0 100 100", mark_body(b, f, small), f"{NAME} mark")
        out(f"01-logo/{stem}.svg", s)
        for L in (512, 2048):
            png(f"01-logo/png/{stem}-{L}.png", s, L, L)
    for kind in ("horizontal", "stacked", "wordmark"):
        for mode in ("light", "dark"):
            w, h, body = lockup(kind, mode == "dark")
            s = svg(f"0 0 {num(w)} {num(h)}", body, NAME)
            out(f"01-logo/{kind}-{mode}.svg", s)
            for L in (512, 2048):
                png(f"01-logo/png/{kind}-{mode}-{L}.png", s, *longest(w, h, L))

# viewBox is 16 grid-pixels square (1 px margin round the 14 px small mark), so tabs drawing it at 16 or 32 px hit whole pixels.
FAVICON_SVG = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s"><style>.b{fill:%s}.v{fill:%s}'
               '@media (prefers-color-scheme:dark){.b{fill:%s}.v{fill:%s}}</style>%s</svg>')

def build_icons():
    body = "".join(f'<path class="{"b" if r == "body" else "v"}" fill-rule="evenodd" d="{d(g)}"/>' for g, r in louvre(True))
    out("02-icons/favicon.svg", FAVICON_SVG % (f"{num(-U)} {num(-U)} {num(16 * U)} {num(16 * U)}", INK, COOL, PAPER, COOL_D, body))
    for n in (16, 32, 48):  # ink tiles read on light and dark browser tabs
        png(f"02-icons/favicon-{n}.png", favicon_tile(n), n, n)
    png("02-icons/apple-touch-icon.png", icon_tile(180, 0, 0.6), 180, 180)       # iOS rounds it
    for n in (192, 512):
        png(f"02-icons/icon-{n}.png", icon_tile(n, 0.22, 0.62), n, n)
    png("02-icons/icon-maskable-512.png", icon_tile(512, 0, 0.5), 512, 512)      # inside the 80% safe circle
    app = icon_tile(1024, 0.2246, 0.56)
    out("02-icons/app-icon.svg", app)
    png("02-icons/app-icon-1024.png", app, 1024, 1024)
    fg = svg("0 0 432 432", nest(96, 96, 240, 240, 100, 100, mark_body(PAPER, COOL_D)))  # 66/108 dp safe zone
    png("02-icons/android-adaptive-foreground-432.png", fg, 432, 432)
    png("02-icons/android-adaptive-background-432.png", svg("0 0 432 432", f'<rect width="432" height="432" fill="{INK}"/>'), 432, 432)
    # Android 13+ themed icon: one colour on transparent, same safe zone; the launcher tints it.
    mono = svg("0 0 432 432", nest(96, 96, 240, 240, 100, 100, mark_body("#FFFFFF", "#FFFFFF")))
    png("02-icons/android-adaptive-monochrome-432.png", mono, 432, 432)
    out("02-icons/site.webmanifest", json.dumps({
        "name": NAME, "short_name": NAME, "description": TAGLINE, "start_url": "/", "display": "standalone",
        "theme_color": INK, "background_color": INK,
        "icons": [{"src": "/icon-192.png?v=2", "sizes": "192x192", "type": "image/png"},
                  {"src": "/icon-512.png?v=2", "sizes": "512x512", "type": "image/png"},
                  {"src": "/icon-maskable-512.png?v=2", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}]}, indent=2) + "\n")

def supergraphic(size, x, y, dark=False):
    b, f = ("#18232A", "#163846") if dark else ("#ECE9E2", "#D6E8EF")
    return nest(x, y, size, size, 100, 100, mark_body(b, f))

def banner(W, H, safe=None, dark=False, lock_h=None, tagline=True, graphic=True, bg=None):
    """Lockup + tagline, left-aligned and vertically centred in the safe box (x, y, w, h);
    a large Louvre in a background tone sits at the right edge with its open vane in view."""
    sx, sy, sw, sh = safe or (0, 0, W, H)
    lw, lh, lb = lockup("horizontal", dark)
    _, ww, _ = wordmark(INK, 0, 0)
    tw = text(TAGLINE, 1, 0, 0, wght=500)[1]
    tag = min(0.15, (MX1 - MX0 + GAP + ww) / tw / 100) if tagline else 0   # tagline spans the lockup's ink, no wider
    lock_h = lock_h or min(sh * 0.8 / (1 + tag * 3.2), sw * 0.62 * lh / lw)
    lock_w, tag_cap = lw * lock_h / lh, lock_h * tag
    block_h = lock_h + tag_cap * 3.2
    lx, ly = sx, sy + (sh - block_h) / 2
    body = f'<rect width="{W}" height="{H}" fill="{bg or (INK if dark else WARM)}"/>'
    if graphic:
        g = min(H * 1.25, W * 0.5)
        body += supergraphic(g, W - g * 0.8, H - g * 0.97, dark)
    body += nest(lx, ly, lock_w, lock_h, lw, lh, lb)
    if tagline:
        tx = lx + MX0 * lock_h / 100                   # tagline starts under the mark's left edge
        td, _ = text(TAGLINE, tag_cap, tx, ly + lock_h + tag_cap * 1.9, wght=500)
        body += f'<path fill="{MIST if dark else MUTE}" d="{td}"/>'
    return svg(f"0 0 {W} {H}", body, f"{NAME} - {TAGLINE}")

def avatar(n):
    return icon_tile(n, 0, 0.58)

def build_social():
    for rel, n in [("instagram-profile-1080", 1080), ("linkedin-avatar-400", 400), ("x-avatar-400", 400),
                   ("facebook-profile-720", 720), ("youtube-avatar-800", 800), ("whatsapp-640", 640),
                   ("google-business-720", 720)]:
        png(f"03-social/{rel}.png", avatar(n), n, n)
    # Instagram post: stacked lockup on ink + tagline
    sw, sh, sb = lockup("stacked", True)
    L = 1080; h = 430; w = sw * h / sh
    top = (L - h - 120) / 2
    body = (f'<rect width="{L}" height="{L}" fill="{INK}"/>'
            + nest((L - w) / 2, top, w, h, sw, sh, sb)
            + f'<path fill="{MIST}" d="{text_c(TAGLINE, 34, L / 2, top + h + 100, wght=500)}"/>')
    png("03-social/instagram-post-1080.png", svg(f"0 0 {L} {L}", body), L, L)
    for rel, W, H, safe, dark in [
        ("linkedin-banner-1128x191", 1128, 191, (240, 24, 700, 143), False),   # avatar overlaps bottom-left
        ("x-header-1500x500", 1500, 500, (350, 60, 900, 380), False),        # avatar bottom-left, crops top/bottom
        ("facebook-cover-1640x624", 1640, 624, (420, 110, 800, 404), False),  # mobile shows the centre 1200 wide
        ("youtube-banner-2560x1440", 2560, 1440, (627, 508, 1306, 423), False),  # 1546x423 visible on every device
        ("og-image-1200x630", 1200, 630, (80, 80, 1040, 470), False),
    ]:
        png(f"03-social/{rel}.png", banner(W, H, safe, dark), W, H)
    # email signature: white, no graphic, mark-led
    png("03-social/email-signature-1200x300.png",
        banner(1200, 300, (40, 40, 1100, 220), lock_h=130, graphic=False, bg="#FFFFFF"), 1200, 300)

def chat_sample(mode):
    dark = mode == "dark"
    bg, surf, ink, mute, line = ((INK, COOL_TINT_D, PAPER, MIST, "#2E3A41") if dark else ("#FFFFFF", COOL_TINT, INK, MUTE, LINE))
    F = dict(font="Inter.ttf")
    W, H = 720, 300
    av = vane_svg(mode).replace('<svg ', '<svg x="24" y="28" width="44" height="44" ', 1)
    q = text("Which AC should we look at?", 13, 104, 64, wght=500, **F)[0]
    sub = text("Tell me the room, or pick one from your last visit.", 11, 104, 88, wght=400, **F)[0]
    chips, x = "", 104
    for label in ("Bedroom, 1.5 ton split", "Another AC"):
        tw = text(label, 10.5, 0, 0, wght=500, **F)[1]
        chips += (f'<rect x="{num(x)}" y="106" width="{num(tw + 28)}" height="30" rx="15" fill="{bg}" stroke="{line}"/>'
                  f'<path fill="{ink}" d="{text(label, 10.5, x + 14, 125.5, wght=500, **F)[0]}"/>')
        x += tw + 36
    reply = "The bedroom one. It isn’t cooling."
    rw = text(reply, 13, 0, 0, wght=500, **F)[1]
    rx = W - 24 - rw - 32
    body = (f'<rect width="{W}" height="{H}" fill="{bg}"/>'
            f'<path fill="{surf}" d="M88 28h{num(W - 24 - 88 - 160)}a16 16 0 0 1 16 16v{num(108 - 16 - 16)}a16 16 0 0 1-16 16H104a16 16 0 0 1-16-16V32a4 4 0 0 1 4-4z"/>'
            f'<path fill="{ink}" d="{q}"/><path fill="{mute}" d="{sub}"/>{chips}{av}'
            f'<rect x="{num(rx)}" y="180" width="{num(rw + 32)}" height="44" rx="16" fill="{PAPER if dark else INK}"/>'
            f'<path fill="{INK if dark else PAPER}" d="{text(reply, 13, rx + 16, 206.5, wght=500, **F)[0]}"/>'
            f'<path fill="{mute}" d="{text("Vane · the VaquaH assistant", 10, 24, 270, wght=400, **F)[0]}"/>')
    return svg(f"0 0 {W} {H}", body, "Assistant chat sample")

STATES = ("idle", "listening", "thinking", "speaking")

def build_assistant():
    for mode in ("light", "dark"):
        out(f"04-assistant/vane-{mode}.svg", vane_svg(mode))
        out(f"04-assistant/vane-small-{mode}.svg", vane_svg(mode, small=True))
        for st in STATES:
            out(f"04-assistant/states/vane-{st}-{mode}.svg", vane_svg(mode, st))
        for n in (24, 32, 48, 64, 128, 256, 512):
            png(f"04-assistant/png/vane-{mode}-{n}.png", vane_svg(mode, small=n if n <= 32 else False), n, n)
        cs = chat_sample(mode)
        out(f"04-assistant/chat-sample-{mode}.svg", cs)
        png(f"04-assistant/chat-sample-{mode}.png", cs, 1440, 600)
    out("04-assistant/vane-mark.svg", vane_svg("light", with_disc=False))

# ---------------------------------------------------------------- guidelines (HTML -> PDF)
def rgb(h):
    return ", ".join(str(int(h[i:i + 2], 16)) for i in (1, 3, 5))

def inline(s, w, h=None):
    return s.replace("<svg ", f'<svg width="{num(w)}" height="{num(h or w)}" ', 1)

def construction():
    m = LOUVRE["regular"]
    dx, dy = offset()
    cy = 50 + dy
    grid = "".join(f'<line x1="{i}" y1="0" x2="{i}" y2="100"/><line x1="0" y1="{i}" x2="100" y2="{i}"/>' for i in range(0, 101, 10))
    ys = [cy + m["shoulder"], cy + m["slat"][0], cy + m["slat"][1], cy + m["vane"][0]]
    guides = (f'<circle cx="50" cy="{num(cy)}" r="{m["R"]}"/><circle cx="50" cy="{num(cy)}" r="{m["counter"]}"/>'
              f'<line x1="50" y1="0" x2="50" y2="100"/><line x1="0" y1="{num(cy)}" x2="100" y2="{num(cy)}"/>'
              + "".join(f'<line x1="44" y1="{num(y)}" x2="98" y2="{num(y)}" stroke-dasharray="1 1"/>' for y in ys))
    return svg("0 0 100 100", f'<rect width="100" height="100" fill="#FFFFFF"/><g stroke="{COOL}" stroke-opacity=".16" stroke-width=".25">{grid}</g>'
               + mark_body(INK, COOL) + f'<g fill="none" stroke="{COOL}" stroke-width=".35">{guides}</g>')

def guidelines_html():
    hw, hh, hb_ = lockup("horizontal")
    hd = lockup("horizontal", True)
    stw, sth, stb = lockup("stacked")
    sdw, sdh, sdb = lockup("stacked", True)
    ww, wh, wb = lockup("wordmark")
    H = lambda wv, hv, b, h: inline(svg(f"0 0 {num(wv)} {num(hv)}", b), wv * h / hv, h)
    M = lambda b, f, n, small=False: inline(svg("0 0 100 100", mark_body(b, f, small)), n)
    # clear space: x = the counter's diameter (28 units, 0.3 x mark height)
    X = 2 * LOUVRE["regular"]["counter"]
    cs = svg(f"{-X} {-X} {num(hw + 2 * X)} {100 + 2 * X}",
             f'<rect x="{-X}" y="{-X}" width="{num(hw + 2 * X)}" height="{100 + 2 * X}" fill="{COOL}" fill-opacity=".08"/>'
             f'<rect x="0" y="0" width="{num(hw)}" height="100" fill="{WARM}" stroke="{COOL}" stroke-width=".6" stroke-dasharray="2 2"/>' + hb_
             + f'<g fill="{COOL}"><rect x="{-X}" y="{50 - X / 2}" width="{X}" height="{X}" fill-opacity=".3"/>'
             f'<rect x="{num(hw)}" y="{50 - X / 2}" width="{X}" height="{X}" fill-opacity=".3"/>'
             f'<rect x="{num(hw / 2 - X / 2)}" y="{-X}" width="{X}" height="{X}" fill-opacity=".3"/>'
             f'<rect x="{num(hw / 2 - X / 2)}" y="100" width="{X}" height="{X}" fill-opacity=".3"/>'
             f'<path d="{text_c("x", 12, -X / 2, 50 + 4.5, wght=600)}"/><path d="{text_c("x", 12, hw + X / 2, 50 + 4.5, wght=600)}"/>'
             f'<path d="{text_c("x", 12, hw / 2, -X / 2 + 4.5, wght=600)}"/><path d="{text_c("x", 12, hw / 2, 100 + X / 2 + 4.5, wght=600)}"/></g>'
             + inline(svg("0 0 100 100", f'<circle cx="50" cy="{num(50 + offset()[1])}" r="14" fill="none" stroke="{COOL}" stroke-width="1"/>'), 100)
             .replace("<svg ", '<svg x="0" y="0" ', 1))
    closed = [(g, r) for g, r in louvre()]
    cv = closed[1][0]
    x0, y0, x1, y1 = cv.bounds
    closed_body = P(closed[0][0], INK) + P(box(x0, y0, x1, y0 + 7), INK)
    retyped = M(INK, COOL, 100)[M(INK, COOL, 100).index(">") + 1:-6]
    rt_w = text("Vaquah", 10, 0, 0, wght=500, font="Newsreader.ttf")[1]
    donts = [
        ("Don't stretch or squash", mark_body(INK, COOL, tf="translate(50 50) scale(1.18 .78) translate(-50 -50)")),
        ("Don't rotate", mark_body(INK, COOL, tf="rotate(-18 50 50)")),
        ("Don't change the colours", mark_body(COOL, "#C2410C")),
        ("Don't close the open vane", closed_body),
        ("Don't outline", "".join(f'<path fill="none" stroke="{INK}" stroke-width="2" d="{d(g)}"/>' for g, _ in louvre())),
        ("Don't add effects", '<defs><filter id="s"><feDropShadow dx="3" dy="5" stdDeviation="3" flood-opacity=".45"/></filter></defs>'
                              f'<g filter="url(#s)">{mark_body(INK, COOL)}</g>'),
        ("Don't place on busy backgrounds", "".join(f'<rect x="{i * 12.5}" width="12.5" height="100" fill="{c}"/>' for i, c in
                                                     enumerate(["#0A7EA8", "#C2410C", "#6FCBEA", "#4C5960", "#E8F3F7", "#111A1F", "#DCD8CF", "#075E7E"]))
                                             + mark_body(INK, COOL)),
        ("Don't retype the wordmark", f'<g transform="translate({num(50 - (22 + 4 + rt_w) / 2 - 22 * .08)} 39) scale(.22)">{retyped}</g>'
                                       f'<path fill="{INK}" d="{text("Vaquah", 10, 50 - (22 + 4 + rt_w) / 2 + 26, 55, wght=500, font="Newsreader.ttf")[0]}"/>'),
    ]
    dont_html = "".join(f'<figure class="dont">{inline(svg("0 0 100 100", b), 118)}<figcaption>{t}</figcaption></figure>' for t, b in donts)
    pal = "".join(f'<li><span style="background:{h}"></span><b>{n}</b><code>{h}</code><code>RGB {rgb(h)}</code><em>{r}</em></li>' for n, h, r in PALETTE)
    states = "".join(f'<figure>{inline(vane_svg(m, s), 72)}<figcaption>{s} · {m}</figcaption></figure>'
                     for m in ("light", "dark") for s in STATES)
    sizes = "".join(f'<figure>{inline(vane_svg("light", small=n if n <= 32 else False), n)}<figcaption>{n}{" · small" if n <= 32 else ""}</figcaption></figure>'
                    for n in (24, 32, 48, 64))
    msizes = "".join(f'<figure>{M(INK, COOL, n, n <= 32)}<figcaption>{n} px{" · small" if n <= 32 else ""}</figcaption></figure>'
                     for n in (16, 24, 32, 48, 64))
    mi = icon_tile(512, 0, 0.5)
    mask = svg("0 0 512 512", mi[mi.index(">") + 1:-6]
               + f'<circle cx="256" cy="256" r="204.8" fill="none" stroke="{COOL_D}" stroke-width="3" stroke-dasharray="10 8"/>')
    icons = (f'<figure>{inline(icon_tile(1024, 0.2246, 0.56), 150)}<figcaption>App icon · 1024</figcaption></figure>'
             f'<figure>{inline(mask, 150)}<figcaption>Maskable · mark inside the 80% circle</figcaption></figure>'
             f'<figure><div class="row" style="gap:4mm;align-items:flex-end">{inline(favicon_tile(48), 48)}{inline(favicon_tile(32), 32)}{inline(favicon_tile(16), 16)}</div>'
             f'<figcaption>Favicons 48/32/16 · small-size mark</figcaption></figure>')
    social = "".join(f'<figure><img src="file://{KIT}/03-social/{f}" style="width:{w}mm;border-radius:2mm;box-shadow:0 0 0 1px #0001"><figcaption>{c}</figcaption></figure>'
                     for f, w, c in (("og-image-1200x630.png", 92, "Link preview · 1200&times;630"),
                                     ("x-header-1500x500.png", 92, "X header · lockup inside the safe zone")))
    chat = f'<img src="file://{KIT}/04-assistant/chat-sample-light.png" style="width:118mm;border-radius:3mm;box-shadow:0 0 0 1px #0001">'
    fonts = os.path.join(FONT_DIR, "")
    m = LOUVRE["regular"]
    return f"""<!doctype html><html><head><meta charset="utf-8"><title>VaquaH brand guidelines</title><style>
@font-face{{font-family:Manrope;src:url('file://{fonts}Manrope.ttf');font-weight:200 800}}
@font-face{{font-family:Inter;src:url('file://{fonts}Inter.ttf');font-weight:100 900}}
@font-face{{font-family:Newsreader;src:url('file://{fonts}Newsreader.ttf');font-weight:200 800}}
@page{{size:297mm 210mm;margin:0}} *{{box-sizing:border-box}}
body{{margin:0;font:12.5px/1.55 Inter,sans-serif;color:{INK};-webkit-print-color-adjust:exact;print-color-adjust:exact}}
.pg{{width:297mm;height:210mm;padding:16mm 18mm;page-break-after:always;position:relative;background:{WARM};overflow:hidden}}
.pg.ink{{background:{INK};color:{PAPER}}}
.no{{font:500 10px Inter;letter-spacing:.08em;text-transform:uppercase;color:{MUTE};margin-bottom:6mm}}
.ink .no{{color:{MIST}}}
h2{{font:500 30px/1.1 Newsreader;letter-spacing:-.01em;margin:0 0 3mm}}
p{{max-width:122mm;margin:0 0 3mm;color:#3A464C}} .ink p{{color:#C9D0D3}}
.row{{display:flex;gap:8mm;align-items:center;flex-wrap:wrap}} .col2{{display:grid;grid-template-columns:1fr 1fr;gap:10mm;align-items:start}}
figure{{margin:0;display:flex;flex-direction:column;align-items:center;gap:2mm}} figcaption{{font-size:10px;color:{MUTE}}}
.card{{background:#fff;border-radius:4mm;padding:8mm;display:flex;align-items:center;justify-content:center;min-height:45mm}}
.card.d{{background:{INK}}}
.pal{{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(5,1fr);gap:4mm}}
.pal li{{background:#fff;border-radius:3mm;padding:3mm;display:grid;gap:.5mm;font-size:11px}}
.pal span{{height:18mm;border-radius:2mm;margin-bottom:2mm;box-shadow:inset 0 0 0 1px #0001}} .pal code{{font-size:10.5px}} .pal em{{font-style:normal;color:{MUTE};font-size:10px;line-height:1.35}}
.dont{{background:#fff;border-radius:3mm;padding:5mm}} .dont figcaption{{color:#B42318;font-weight:600;text-align:center}}
.donts{{display:grid;grid-template-columns:repeat(4,1fr);gap:4mm;margin-top:5mm}}
ul.rules{{margin:0;padding-left:5mm;max-width:125mm}} ul.rules li{{margin-bottom:1.5mm}}
.type b{{display:block;font-size:34px;line-height:1.1;margin-bottom:2mm}} .type{{background:#fff;border-radius:3mm;padding:6mm}}
.spec{{display:grid;grid-template-columns:auto 1fr;gap:1mm 5mm;font-size:11.5px;margin-top:5mm}} .spec dt{{color:{MUTE}}} .spec dd{{margin:0}}
.foot{{position:absolute;left:18mm;bottom:10mm;font-size:9.5px;color:{MUTE}}}
</style></head><body>
<section class="pg ink"><div class="no">Brand guidelines · v1.0 · November 2026</div>
<div style="margin-top:40mm">{H(*hd, 76)}</div>
<p style="margin-top:10mm;font-size:17px">{TAGLINE}.</p>
<div class="foot" style="color:{MIST}">Louvre mark · Vane assistant · Manrope wordmark · Newsreader + Inter · Cool on ink and warm paper</div></section>

<section class="pg"><div class="no">01 · The mark</div><div class="col2"><div><h2>Louvre</h2>
<p>VaquaH's mark is built on the same skeleton as Invaq's: three quarter-circles and one square quadrant around a round counter,
which together read as a <b>q</b>, the letter at the heart of both names.</p>
<p>Here the square quadrant is cut short and carries on as the louvre of an air conditioner: a slot, one slat, and a last vane tilted open
in Cool. That open vane is the only colour in the mark. It is the moment the AC is running.</p>
<p>Use the master files in <code>01-logo/</code>. Never redraw the mark, and never set the wordmark in live type.</p></div>
<div><div class="row" style="justify-content:flex-start">{M(INK, COOL, 120)}{M(INK, INK, 120)}{M(COOL, COOL, 120)}</div>
<div class="row" style="margin-top:6mm"><span class="card d" style="min-height:0;padding:6mm">{M(PAPER, COOL_D, 108)}</span>
<span class="card d" style="min-height:0;padding:6mm;background:{COOL}">{M("#FFFFFF", "#FFFFFF", 108)}</span></div>
<p style="margin-top:5mm;font-size:11px;color:{MUTE}">Two-tone (default) · ink · cool · on dark · white</p></div></div></section>

<section class="pg"><div class="no">02 · Construction</div><div class="col2"><div><h2>On the grid</h2>
<p>The mark is drawn on a 100&times;100 grid with 8 units of margin left and right. All measurements are taken from the centre of the disc.</p>
<dl class="spec"><dt>Disc radius</dt><dd>{m['R']}</dd><dt>Counter radius</dt><dd>{m['counter']} (diameter = clear space x)</dd>
<dt>Shoulder</dt><dd>square quadrant ends {m['shoulder']} below centre</dd><dt>Slot</dt><dd>{m['slat'][0] - m['shoulder']}</dd>
<dt>Slat</dt><dd>{m['slat'][0]} to {m['slat'][1]} below centre</dd><dt>Open vane</dt><dd>top {m['vane'][0]}, right edge {m['vane'][1]}, swings out to {m['vane'][2]}; tilted {round(math.degrees(math.atan2(m['vane'][2] - m['vane'][1], m['R'] - m['tilt'])), 1)}&deg;</dd>
<dt>Optical centre</dt><dd>centred on its bounding box: the disc sits {abs(round(offset()[1], 1))} above the grid centre</dd></dl>
<p style="margin-top:5mm">The small-size mark keeps the same parts on a 14&nbsp;px grid: wider slots (1&nbsp;px), a 1&nbsp;px slat and a 2&nbsp;px vane,
so the louvre still reads at 16&nbsp;px.</p>
<div class="row" style="margin-top:4mm;align-items:flex-end">{M(INK, COOL, 96, True)}{inline(favicon_tile(48), 48)}{inline(favicon_tile(16), 16)}</div></div>
<figure>{inline(construction(), 360)}<figcaption>Construction on the 100&times;100 grid</figcaption></figure></div></section>

<section class="pg"><div class="no">03 · Lockups</div><h2>Horizontal, stacked, wordmark</h2>
<p>Horizontal is the default. Use stacked where the space is square, and the wordmark alone only where the mark already appears nearby.
The wordmark is Manrope Bold, outlined, with a capital V and a capital H.</p>
<div class="col2" style="margin-top:6mm;grid-template-columns:1.3fr 1fr"><div class="card">{H(hw, hh, hb_, 70)}</div><div class="card d">{H(*hd, 56)}</div>
<div class="card">{H(stw, sth, stb, 118)}</div><div class="row" style="gap:5mm"><div class="card d" style="flex:1">{H(sdw, sdh, sdb, 118)}</div><div class="card" style="flex:1.3">{H(ww, wh, wb, 40)}</div></div></div></section>

<section class="pg"><div class="no">04 · Clear space</div><h2>Give it room</h2>
<p>Keep clear space of <b>x</b> on every side, where x is the diameter of the counter (0.3&times; the mark height). Nothing goes inside it:
not text, not photo edges, not other logos.</p>
<div style="margin-top:10mm">{inline(cs, (hw + 2 * X) * 1.8, (100 + 2 * X) * 1.8)}</div></section>

<section class="pg"><div class="no">05 · Minimum size</div><div class="col2"><div><h2>Small, but still a louvre</h2>
<ul class="rules"><li>Mark: 16&nbsp;px on screen, 5&nbsp;mm in print.</li>
<li>At 32&nbsp;px and below use <b>mark-small-size</b>. Its slots are wider and snapped to pixels, so the slat and the open vane survive.</li>
<li>Horizontal lockup: 32&nbsp;px tall on screen, 10&nbsp;mm in print. Below that, use the mark alone.</li><li>Stacked lockup: 64&nbsp;px tall.</li>
<li>Favicons always use the small-size mark on an ink tile.</li></ul></div>
<div class="card" style="display:block"><div class="row" style="align-items:flex-end;flex-wrap:nowrap">{msizes}</div>
<div class="row" style="margin-top:8mm;align-items:flex-end">{H(hw, hh, hb_, 32)}<span style="font-size:10px;color:{MUTE}">Horizontal at 32 px</span></div></div></div></section>

<section class="pg"><div class="no">06 · Colour</div><h2>Ink and paper, one cool accent</h2>
<p>Ink, Paper and Warm paper carry the brand. Cool appears once per surface: the open vane, the assistant, the main link. Keep it off large areas.</p>
<ul class="pal" style="margin-top:6mm">{pal}</ul></section>

<section class="pg"><div class="no">07 · Type</div><div class="col2" style="grid-template-columns:1fr 1fr 1fr">
<div class="type"><b style="font:700 34px/1.1 Manrope">Manrope</b>The wordmark only (Bold 700, outlined), and the tagline under it (Medium 500). Not for headlines or body text.
<div style="margin-top:5mm">{H(ww, wh, wb, 34)}</div><div style="font:500 13px Manrope;color:{MUTE}">{TAGLINE}</div></div>
<div class="type"><b style="font:500 34px/1.1 Newsreader">Newsreader</b>Website headlines and editorial moments. Regular 400 to Semibold 600; let optical sizing do its work.
<div style="font:500 26px/1.2 Newsreader;margin-top:5mm">Cool rooms, on time.</div></div>
<div class="type"><b style="font:600 34px/1.1 Inter">Inter</b>Everything in the interface: body text, buttons, forms, the assistant. Regular 400, Medium 500, Semibold 600.
<div style="font:500 16px/1.4 Inter;margin-top:5mm">Book a service visit<br><span style="color:{MUTE};font-weight:400;font-size:13px">1.5 ton split · Alkapuri, Vadodara</span></div></div></div>
<p style="margin-top:8mm">Never retype "VaquaH" in a font to make a logo. Use the outlined files in <code>01-logo/</code>.</p></section>

<section class="pg"><div class="no">08 · Don't</div><h2>Keep it exact</h2><p>The mark only works when its geometry and its one colour are untouched.</p>
<div class="donts">{dont_html}</div></section>

<section class="pg"><div class="no">09 · Assistant</div><div class="col2"><div><h2>Vane</h2>
<p>The website assistant. Vane is the louvre's slats on their own, stepping down like air leaving a split unit. It is the logo's family, not the logo.</p>
<ul class="rules"><li>Always inside its disc: Paper on light, <code>{DISC_D}</code> on dark. Vanes in Cool (Cool on dark on ink).</li>
<li><b>Idle</b>: three vanes, stepping shorter. <b>Listening</b>: the middle vane reaches out toward the person.
<b>Thinking</b>: three dots fill in left to right. <b>Speaking</b>: lengths vary like a level meter; animate between a few such frames.</li>
<li>Assistant messages sit on Cool tint, the person's messages on Ink.</li>
<li>Never use Vane as the company logo, and never give it a face.</li><li>At 32&nbsp;px and below use <b>vane-small</b>.</li></ul>
<div style="margin-top:5mm">{chat}</div></div>
<div class="card" style="display:block"><div class="row" style="gap:5mm">{states}</div><div class="row" style="margin-top:8mm;align-items:flex-end">{sizes}</div></div></div></section>

<section class="pg"><div class="no">10 · App icon and social</div><div class="col2"><div><h2>One icon everywhere</h2>
<ul class="rules"><li>Ink background, Paper mark, Cool-on-dark vane. No text, no gradients, no border.</li>
<li>Mark at 56% of the tile for app icons, 50% for maskable (stays inside the 80% safe circle).</li>
<li>Android adaptive: foreground mark within the central 66&nbsp;dp of 108&nbsp;dp, background solid ink.</li>
<li>Favicons use the small-size mark on a rounded ink tile so they read on light and dark tabs; favicon.svg follows the tab theme.</li>
<li>Social banners: lockup and tagline inside each platform's safe zone, on Warm paper, with a large tone-on-tone Louvre at the edge.</li></ul>
<div class="row" style="margin-top:8mm;align-items:flex-end">{icons}</div></div>
<div style="display:grid;gap:6mm">{social}</div></div></section>
</body></html>"""

# ---------------------------------------------------------------- run
def main():
    ensure_fonts()
    for sub in ("01-logo", "02-icons", "03-social", "04-assistant"):
        shutil.rmtree(os.path.join(KIT, sub), ignore_errors=True)
    os.makedirs(TMP, exist_ok=True)
    build_logo(); build_icons(); build_social(); build_assistant()
    root = subprocess.run(["npm", "root", "-g"], capture_output=True, text=True).stdout.strip()
    env = {**os.environ, "NODE_PATH": root}
    jobs = os.path.join(TMP, "jobs.json")
    with open(jobs, "w") as fh:
        json.dump(JOBS, fh)
    subprocess.run(["node", os.path.join(KIT, "render.cjs"), jobs], check=True, env=env)
    for j in JOBS:
        Image.open(j["out"]).save(j["out"], optimize=True)
    ico = [Image.open(out(f"02-icons/favicon-{n}.png")) for n in (16, 32, 48)]
    ico[2].save(out("02-icons/favicon.ico"), sizes=[(16, 16), (32, 32), (48, 48)], append_images=ico[:2])
    # the guidelines embed rendered social and chat PNGs, so they go last
    gl = os.path.join(TMP, "guidelines.html")
    with open(gl, "w") as fh:
        fh.write(guidelines_html())
    with open(jobs, "w") as fh:
        json.dump([dict(pdf=os.path.join(KIT, "brand-guidelines.pdf"), html=gl)], fh)
    subprocess.run(["node", os.path.join(KIT, "render.cjs"), jobs], check=True, env=env)
    print(f"{len(JOBS)} PNGs + favicon.ico + PDF rendered")

if __name__ == "__main__":
    main()
