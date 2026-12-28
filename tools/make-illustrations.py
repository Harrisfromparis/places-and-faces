#!/usr/bin/env python3
"""Generates the Faces and Places landmark illustrations (data/landmarks/*.svg).
Minimal line drawings, one-point perspective, brand palette. Run: python3 tools/make-illustrations.py"""
import os
OUT = os.path.join(os.path.dirname(__file__), '..', 'data', 'landmarks')
INK, MUTED, LINE, PAPER, PAPER2, CLAY, GOLD, WHITE = '#121212', '#5B5B66', '#E3E3EA', '#F7F7FA', '#EEEEF3', '#FC5200', '#B08A3E', '#FFFFFF'

# Room box: back wall corners and the frame it opens onto.
F = dict(l=28, r=612, t=26, b=304)          # frame (near plane)
B = dict(l=208, r=432, t=92, b=226)         # back wall (far plane)

def lerp(a, b, t): return a + (b - a) * t
def wall(side, d, h):
    """Point on a side wall. d: 0 near .. 1 back wall. h: 0 floor .. 1 ceiling."""
    x = lerp(F['l'], B['l'], d) if side == 'L' else lerp(F['r'], B['r'], d)
    yb, yt = lerp(F['b'], B['b'], d), lerp(F['t'], B['t'], d)
    return (x, lerp(yb, yt, h))
def floor(u, d):
    """Point on the floor. u: 0 left .. 1 right, d: 0 near .. 1 back."""
    xl, xr = lerp(F['l'], B['l'], d), lerp(F['r'], B['r'], d)
    return (lerp(xl, xr, u), lerp(F['b'], B['b'], d))
def back(u, h):
    return (lerp(B['l'], B['r'], u), lerp(B['b'], B['t'], h))
def scale_at(d): return lerp(1, (B['r'] - B['l']) / (F['r'] - F['l']), d)
def pts(*p): return ' '.join(f'{x:.1f},{y:.1f}' for x, y in p)
def poly(p, fill='none', stroke=INK, sw=1.6, extra=''):
    return f'<polygon points="{pts(*p)}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round" {extra}/>'
def line(a, b, stroke=INK, sw=1.6, extra=''):
    return f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="{stroke}" stroke-width="{sw}" stroke-linecap="round" {extra}/>'
def path(d, stroke=INK, sw=1.6, fill='none', extra=''):
    return f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round" {extra}/>'
def text(x, y, s, size=13, fill=INK, anchor='middle', family="'Inter Tight', 'Helvetica Neue', Arial, sans-serif", weight=500, extra=''):
    return f'<text x="{x:.1f}" y="{y:.1f}" font-family="{family}" font-size="{size}" font-weight="{weight}" fill="{fill}" text-anchor="{anchor}" {extra}>{s}</text>'
SERIF = "'Instrument Serif', Georgia, 'Times New Roman', serif"

def room(boards=True):
    """Floor, side walls and back wall of the box."""
    o = []
    o.append(poly([floor(0, 0), floor(1, 0), floor(1, 1), floor(0, 1)], fill=PAPER2, stroke='none'))
    o.append(poly([(F['l'], F['t']), (F['r'], F['t']), (B['r'], B['t']), (B['l'], B['t'])], fill='#F8F6F2', stroke='none'))
    o.append(poly([back(0, 0), back(1, 0), back(1, 1), back(0, 1)], fill=WHITE, stroke=INK, sw=1.4))
    for a, b in [((F['l'], F['t']), (B['l'], B['t'])), ((F['r'], F['t']), (B['r'], B['t'])), ((F['l'], F['b']), (B['l'], B['b'])), ((F['r'], F['b']), (B['r'], B['b']))]:
        o.append(line(a, b, sw=1.4))
    if boards:
        for u in [i / 8 for i in range(1, 8)]:
            o.append(line(floor(u, 0), floor(u, 1), stroke=LINE, sw=1))
    # Skirting on side walls
    o.append(line(wall('L', 0, .03), wall('L', 1, .03), stroke=LINE, sw=1))
    o.append(line(wall('R', 0, .03), wall('R', 1, .03), stroke=LINE, sw=1))
    return o

def side_door(side, d1, d2, h=.62, open_=False, plate=None, accent=False, fill=WHITE):
    a, b, c, dd = wall(side, d1, 0), wall(side, d2, 0), wall(side, d2, h), wall(side, d1, h)
    o = [poly([a, b, c, dd], fill=fill, stroke=INK, sw=1.6)]
    hx = wall(side, d2 - (d2 - d1) * .16, h * .46) if side == 'L' else wall(side, d2 - (d2 - d1) * .16, h * .46)
    o.append(f'<circle cx="{hx[0]:.1f}" cy="{hx[1]:.1f}" r="2.6" fill="{CLAY if accent else INK}"/>')
    if plate:
        p = wall(side, (d1 + d2) / 2, h + .08)
        o.append(text(p[0], p[1], plate, size=11 * scale_at((d1 + d2) / 2) + 3, fill=MUTED))
    return o

def back_door(u1, u2, h=.78, fill=WHITE, double=False, glass=False):
    a, b, c, d = back(u1, 0), back(u2, 0), back(u2, h), back(u1, h)
    o = [poly([a, b, c, d], fill=fill, stroke=INK, sw=1.6)]
    if double:
        m = (u1 + u2) / 2
        o.append(line(back(m, 0), back(m, h)))
    if glass:
        for uu1, uu2 in ([(u1 + .02, (u1 + u2) / 2 - .015), ((u1 + u2) / 2 + .015, u2 - .02)] if double else [(u1 + .03, u2 - .03)]):
            o.append(poly([back(uu1, .38), back(uu2, .38), back(uu2, h - .06), back(uu1, h - .06)], fill='#EEF0EE', stroke=MUTED, sw=1))
    return o

def chair(cx, cy, s=1.0, highlight=False, num=None):
    """Front-facing chair (seen from behind/front, simple)."""
    w, sh, bh = 46 * s, 30 * s, 44 * s
    col = CLAY if highlight else INK
    fill = '#F3DED5' if highlight else WHITE
    o = []
    o.append(path(f'M{cx - w/2:.1f},{cy:.1f} L{cx - w/2:.1f},{cy - bh:.1f} Q{cx - w/2:.1f},{cy - bh - 6*s:.1f} {cx - w/2 + 6*s:.1f},{cy - bh - 6*s:.1f} L{cx + w/2 - 6*s:.1f},{cy - bh - 6*s:.1f} Q{cx + w/2:.1f},{cy - bh - 6*s:.1f} {cx + w/2:.1f},{cy - bh:.1f} L{cx + w/2:.1f},{cy:.1f} Z', stroke=col, sw=1.6, fill=fill))
    o.append(poly([(cx - w/2 - 3*s, cy), (cx + w/2 + 3*s, cy), (cx + w/2 + 1*s, cy + 8*s), (cx - w/2 - 1*s, cy + 8*s)], fill=fill, stroke=col, sw=1.6))
    o.append(line((cx - w/2 + 2*s, cy + 8*s), (cx - w/2 + 4*s, cy + sh), stroke=col))
    o.append(line((cx + w/2 - 2*s, cy + 8*s), (cx + w/2 - 4*s, cy + sh), stroke=col))
    if num is not None:
        o.append(f'<circle cx="{cx:.1f}" cy="{cy - bh/2 - 2*s:.1f}" r="{10*s:.1f}" fill="{CLAY if highlight else PAPER}" stroke="{col}" stroke-width="1.2"/>')
        o.append(text(cx, cy - bh/2 - 2*s + 4.2*s, str(num), size=12.5*s, fill=WHITE if highlight else INK, weight=600))
    return o

def plant(x, y, s=1.0):
    o = [path(f'M{x-12*s:.1f},{y:.1f} L{x-9*s:.1f},{y+22*s:.1f} L{x+9*s:.1f},{y+22*s:.1f} L{x+12*s:.1f},{y:.1f} Z', fill=PAPER2)]
    for dx, dy, cx in [(-16, -34, -14), (2, -46, -6), (18, -30, 10), (-4, -26, 0), (10, -40, 8)]:
        o.append(path(f'M{x:.1f},{y:.1f} Q{x+cx*s:.1f},{y+dy*.6*s:.1f} {x+dx*s:.1f},{y+dy*s:.1f}', stroke=MUTED, sw=1.4))
    return o

def window_back(u1, u2, h1=.38, h2=.86, blind=False):
    o = [poly([back(u1, h1), back(u2, h1), back(u2, h2), back(u1, h2)], fill='#F1F3F2', stroke=INK, sw=1.4)]
    m = (u1 + u2) / 2
    o.append(line(back(m, h1), back(m, h2), stroke=MUTED, sw=1))
    if blind:
        for k in range(1, 6):
            hh = h2 - (h2 - h1) * k / 12
            o.append(line(back(u1, hh), back(u2, hh), stroke=LINE, sw=1))
    # gentle hill line outside
    a, b = back(u1, h1 + .12), back(u2, h1 + .2)
    o.append(path(f'M{a[0]:.1f},{a[1]:.1f} Q{(a[0]+b[0])/2:.1f},{a[1]-14:.1f} {b[0]:.1f},{b[1]:.1f}', stroke=LINE, sw=1.2))
    return o

def sign_hanging(cx, y, w, label, arrow=None):
    o = [line((cx - w/2 + 10, y - 16), (cx - w/2 + 10, y - 2), stroke=MUTED, sw=1), line((cx + w/2 - 10, y - 16), (cx + w/2 - 10, y - 2), stroke=MUTED, sw=1)]
    o.append(f'<rect x="{cx - w/2:.1f}" y="{y:.1f}" width="{w:.1f}" height="22" rx="4" fill="{INK}"/>')
    o.append(text(cx, y + 15, label, size=11.5, fill=WHITE, weight=500))
    return o

def frame(title, body, highlight_caption=True):
    caption = 'Illustration — not a photograph of the premises'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" role="img" aria-labelledby="t d">
<title id="t">{title}</title><desc id="d">Line illustration of {title.lower()}. {caption}.</desc>
<rect width="640" height="360" fill="{PAPER}"/>
<g>{''.join(body)}</g>
<rect x="28" y="26" width="584" height="278" fill="none" stroke="{INK}" stroke-width="1.4" rx="2"/>
<line x1="28" y1="322" x2="612" y2="322" stroke="{LINE}" stroke-width="1"/>
<text x="28" y="343" font-family="'Inter Tight', 'Helvetica Neue', Arial, sans-serif" font-size="12" fill="{MUTED}" letter-spacing=".2">{caption}</text>
<text x="612" y="344" font-family="{SERIF}" font-style="italic" font-size="17" fill="{INK}" text-anchor="end">{title}</text>
</svg>'''

def clip(body):
    return ['<clipPath id="c"><rect x="28" y="26" width="584" height="278"/></clipPath><g clip-path="url(#c)">'] + body + ['</g>']

def arrow_floor(points, col=CLAY):
    d = 'M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in points)
    (x1, y1), (x2, y2) = points[-2], points[-1]
    import math
    a = math.atan2(y2 - y1, x2 - x1)
    h = [(x2 - 11 * math.cos(a - .45), y2 - 11 * math.sin(a - .45)), (x2, y2), (x2 - 11 * math.cos(a + .45), y2 - 11 * math.sin(a + .45))]
    return [path(d, stroke=col, sw=2.4, extra='stroke-dasharray="1 7"'), path('M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in h), stroke=col, sw=2.4)]

# ---------------------------------------------------------------- scenes
def entry():
    o = []
    g = 262  # ground line
    o.append(f'<rect x="28" y="26" width="584" height="278" fill="#F8F6F2"/>')
    o.append(f'<rect x="28" y="{g}" width="584" height="{304-g}" fill="{PAPER2}"/>')
    # facade
    o.append(f'<rect x="120" y="70" width="400" height="{g-70-18}" fill="{WHITE}" stroke="{INK}" stroke-width="1.6"/>')
    for x in range(132, 520, 28):
        o.append(line((x, 74), (x, g - 22), stroke='#EFEBE4', sw=1))
    # windows
    for x in [150, 430]:
        o.append(f'<rect x="{x}" y="104" width="60" height="70" fill="#F1F3F2" stroke="{INK}" stroke-width="1.4"/>')
        o.append(line((x + 30, 104), (x + 30, 174), stroke=MUTED, sw=1))
    # arch doorway
    o.append(path(f'M270,{g-18} L270,140 A50,50 0 0 1 370,140 L370,{g-18}', stroke=INK, sw=2, fill='#F1F3F2'))
    o.append(path(f'M282,{g-18} L282,142 A38,38 0 0 1 358,142 L358,{g-18}', stroke=MUTED, sw=1.2))
    o.append(line((320, 106), (320, g - 18), stroke=MUTED, sw=1.2))
    o.append(f'<circle cx="312" cy="{g-70}" r="2.6" fill="{CLAY}"/><circle cx="328" cy="{g-70}" r="2.6" fill="{CLAY}"/>')
    # sign plaque
    o.append(f'<rect x="258" y="78" width="124" height="20" rx="3" fill="{INK}"/>')
    o.append(text(320, 92, 'GP PRACTICE', size=10.5, fill=WHITE, weight=600, extra='letter-spacing="1.6"'))
    # wall lamp
    o.append(f'<circle cx="398" cy="132" r="5" fill="{GOLD}"/>')
    o.append(f'<circle cx="398" cy="132" r="14" fill="{GOLD}" opacity=".12"/>')
    # ramp from right up to door landing
    o.append(poly([(260, g - 18), (380, g - 18), (520, g), (260, g)], fill=PAPER2, stroke=INK, sw=1.6))
    o.append(line((380, g - 18), (380, g), stroke=MUTED, sw=1))
    # handrail
    o.append(path(f'M384,{g-44} L520,{g-26} L560,{g-26}', stroke=INK, sw=2))
    for x in (400, 460, 516):
        o.append(line((x, g - 44 + (x - 384) * 18 / 136), (x, g - 18 + (x - 380) * 18 / 140), stroke=INK, sw=1.4))
    o.append(line((556, g - 26), (556, g), stroke=INK, sw=1.4))
    o.append(path(f'M256,{g-44} L256,{g-18}', stroke=INK, sw=1.4))
    # step-free arrow
    o += arrow_floor([(560, g + 22), (470, g + 6), (390, g - 6)])
    # ground details
    o += plant(96, g - 22, 1.0)
    o += plant(572, g - 22, .8)
    o.append(text(470, g + 34, 'gentle ramp', size=11, fill=CLAY, family=SERIF, weight=400, extra='font-style="italic"'))
    return frame('Entrance and ramp', clip(o))

def ramp():
    o = [f'<rect x="28" y="26" width="584" height="278" fill="#F8F6F2"/>']
    o.append(f'<rect x="28" y="256" width="584" height="48" fill="{PAPER2}"/>')
    # back wall with inner door
    o.append(f'<rect x="420" y="96" width="120" height="132" fill="{WHITE}" stroke="{INK}" stroke-width="1.6"/>')
    o.append(f'<rect x="436" y="112" width="88" height="60" fill="#F1F3F2" stroke="{MUTED}" stroke-width="1"/>')
    o.append(text(480, 90, 'Main corridor', size=11, fill=MUTED))
    # ramp side elevation
    o.append(poly([(70, 256), (410, 228), (560, 228), (560, 256)], fill=PAPER2, stroke=INK, sw=1.6))
    o.append(line((410, 228), (410, 256), stroke=MUTED, sw=1))
    # handrails (two heights)
    for off in (36, 52):
        o.append(path(f'M58,{256-off} L410,{228-off} L566,{228-off}', stroke=INK if off == 36 else MUTED, sw=2 if off == 36 else 1.4))
    for x in [80, 180, 280, 380, 470, 548]:
        y = 256 - (x - 70) * 28 / 340 if x < 410 else 228
        o.append(line((x, y), (x, y - 52), stroke=INK, sw=1.2))
    o.append(path('M58,220 Q48,220 48,230 L48,238', stroke=INK, sw=2))
    # gradient note
    o.append(path('M150,286 L330,272', stroke=CLAY, sw=1.4, extra='stroke-dasharray="2 5"'))
    o.append(text(240, 297, '1 : 20 — about 5%', size=12, fill=CLAY, family=SERIF, weight=400, extra='font-style="italic"'))
    o.append(text(488, 220, 'landing', size=11, fill=MUTED, family=SERIF, weight=400, extra='font-style="italic"'))
    o += arrow_floor([(120, 244), (250, 233), (380, 222)])
    return frame('Ramp landing', clip(o))

def hall():
    o = room()
    # openings on both side walls
    o += side_door('L', .35, .7, h=.74, fill='#F3F1EC')
    o += side_door('R', .35, .7, h=.74, fill='#F3F1EC')
    # lift on back wall left, stairs hint right
    o += back_door(.08, .36, h=.8, fill='#EDEBE6', double=True)
    a = back(.22, .9); o.append(f'<rect x="{a[0]-14:.1f}" y="{a[1]-8:.1f}" width="28" height="12" rx="2" fill="{INK}"/>'); o.append(text(a[0], a[1] + 1.5, '0 · 1', size=7.5, fill=WHITE))
    o += window_back(.52, .92, h1=.36, h2=.78)
    o += sign_hanging(320, 52, 300, '←  Reception    ·    Lift ↑    ·    Toilet  →')
    o += arrow_floor([floor(.5, 0.02), floor(.5, .5), floor(.48, .78)])
    o.append(f'<circle cx="{floor(.5,.78)[0]:.1f}" cy="{floor(.5,.78)[1]:.1f}" r="5" fill="{CLAY}"/>')
    return frame('Main corridor junction', clip(o))

def reception():
    o = room()
    o += window_back(.62, .92, blind=True)
    o.append(f'<rect x="{back(.1,.9)[0]:.1f}" y="{back(.1,.92)[1]:.1f}" width="{back(.5,0)[0]-back(.1,0)[0]:.1f}" height="16" rx="3" fill="{INK}"/>')
    o.append(text((back(.1, 0)[0] + back(.5, 0)[0]) / 2, back(.1, .92)[1] + 11.5, 'RECEPTION', size=9.5, fill=WHITE, weight=600, extra='letter-spacing="1.8"'))
    # counter: two heights (lowered section on the right)
    y_top, y_low, y_fl = 196, 214, 262
    o.append(poly([(150, y_top), (370, y_top), (370, y_fl), (150, y_fl)], fill=WHITE, stroke=INK, sw=1.6))
    o.append(poly([(150, y_top), (370, y_top), (384, y_top - 12), (168, y_top - 12)], fill=PAPER2, stroke=INK, sw=1.6))
    o.append(poly([(370, y_low), (490, y_low), (490, y_fl), (370, y_fl)], fill=WHITE, stroke=INK, sw=1.6))
    o.append(poly([(370, y_low), (490, y_low), (500, y_low - 10), (380, y_low - 10)], fill=PAPER2, stroke=INK, sw=1.6))
    o.append(line((150, 226), (370, 226), stroke=LINE, sw=1))
    # screen + bell
    o.append(poly([(230, y_top - 12), (226, y_top - 46), (276, y_top - 50), (278, y_top - 14)], fill='#F1F3F2', stroke=INK, sw=1.4))
    o.append(path(f'M420,{y_low-10} a12,12 0 0 1 24,0 Z', fill=GOLD, stroke=INK, sw=1.2))
    # hearing loop symbol (ear) gold
    ex, ey = 456, 240
    o.append(f'<rect x="{ex-14}" y="{ey-14}" width="28" height="28" rx="4" fill="{WHITE}" stroke="{GOLD}" stroke-width="1.4"/>')
    o.append(path(f'M{ex-4},{ey+7} Q{ex-9},{ey+2} {ex-6},{ey-4} Q{ex-1},{ey-10} {ex+5},{ey-5} Q{ex+8},{ey} {ex+2},{ey+3} Q{ex-1},{ey+5} {ex},{ey+8}', stroke=GOLD, sw=1.5))
    o.append(text(430, 288, 'lower counter', size=11, fill=CLAY, family=SERIF, weight=400, extra='font-style="italic"'))
    o += plant(560, 236, .9)
    return frame('Reception counter', clip(o))

def seats_scene(highlight=None, title='Waiting room'):
    o = room()
    o += window_back(.2, .8, h1=.5, h2=.92)
    clock = back(.9, .78)
    o.append(f'<circle cx="{clock[0]:.1f}" cy="{clock[1]:.1f}" r="11" fill="{WHITE}" stroke="{INK}" stroke-width="1.4"/>')
    o.append(line(clock, (clock[0], clock[1] - 7), sw=1.4)); o.append(line(clock, (clock[0] + 5, clock[1] + 2), sw=1.4))
    # back row (1-3) further away, front row (4-6) nearer
    for row, d, s in [((1, 2, 3), .93, .56), ((4, 5, 6), .1, .84)]:
        for k, n in enumerate(row):
            x, y = floor(.25 + k * .25, d)
            o += chair(x, y - 6 * s, s, highlight == n, n)
    if highlight:
        k = (highlight - 1) % 3; d, s = (.93, .56) if highlight <= 3 else (.1, .84)
        x, y = floor(.25 + k * .25, d)
        if highlight <= 3:
            top = y - 6 * s - 44 * s - 6 * s - 14
            o.append(path(f'M{x:.1f},{top:.1f} c-9,-12 -9,-26 0,-26 c9,0 9,14 0,26 Z', fill=CLAY, stroke=CLAY, sw=1))
            o.append(f'<circle cx="{x:.1f}" cy="{top - 17:.1f}" r="3.4" fill="{WHITE}"/>')
            o.append(text(x + 16, top - 18, 'Your seat', size=12, fill=CLAY, anchor='start', family=SERIF, weight=400, extra='font-style="italic"'))
        else:
            o.insert(len(o) - 0, f'<ellipse cx="{x:.1f}" cy="{y + 20:.1f}" rx="42" ry="9" fill="none" stroke="{CLAY}" stroke-width="1.6" stroke-dasharray="2 4"/>')
            o.append(text(x + (48 if k < 2 else -48), y + 24, 'Your seat', size=12.5, fill=CLAY, anchor='start' if k < 2 else 'end', family=SERIF, weight=400, extra='font-style="italic"'))
    o += plant(574, 266, .9)
    return frame(title, clip(o))

def quiet():
    o = room()
    o += window_back(.56, .86, blind=True)
    o.append(f'<rect x="{back(.12,0)[0]:.1f}" y="{back(0,.86)[1]:.1f}" width="74" height="18" rx="3" fill="{WHITE}" stroke="{MUTED}" stroke-width="1"/>')
    o.append(text(back(.12, 0)[0] + 37, back(0, .86)[1] + 12.5, 'Quiet room', size=10, fill=MUTED))
    # rug
    a, b, c, d = floor(.22, .18), floor(.78, .18), floor(.72, .62), floor(.28, .62)
    o.append(poly([a, b, c, d], fill='#F2E9E1', stroke=LINE, sw=1.2))
    # armchair
    cx, cy = 330, 236
    o.append(path(f'M{cx-62},{cy} L{cx-62},{cy-38} Q{cx-62},{cy-52} {cx-48},{cy-52} L{cx-36},{cy-52} L{cx-36},{cy-80} Q{cx-36},{cy-96} {cx-20},{cy-96} L{cx+20},{cy-96} Q{cx+36},{cy-96} {cx+36},{cy-80} L{cx+36},{cy-52} L{cx+48},{cy-52} Q{cx+62},{cy-52} {cx+62},{cy-38} L{cx+62},{cy} Z', fill=WHITE, stroke=INK, sw=1.6))
    o.append(path(f'M{cx-36},{cy-30} L{cx+36},{cy-30}', stroke=MUTED, sw=1.2))
    o.append(line((cx - 54, cy), (cx - 54, cy + 12)))
    o.append(line((cx + 54, cy), (cx + 54, cy + 12)))
    # cushion
    o.append(path(f'M{cx-16},{cy-56} q16,-14 32,0 q-16,12 -32,0 Z', fill='#F3DED5', stroke=CLAY, sw=1.2))
    # floor lamp with gold glow
    lx = 456
    o.append(f'<circle cx="{lx}" cy="128" r="46" fill="{GOLD}" opacity=".10"/>')
    o.append(f'<circle cx="{lx}" cy="128" r="26" fill="{GOLD}" opacity=".14"/>')
    o.append(path(f'M{lx-20},138 L{lx-12},112 L{lx+12},112 L{lx+20},138 Z', fill='#F6EBD3', stroke=INK, sw=1.4))
    o.append(line((lx, 138), (lx, 250), sw=1.4)); o.append(line((lx - 16, 250), (lx + 16, 250), sw=1.6))
    # side table + book
    o.append(f'<rect x="196" y="218" width="44" height="6" fill="{WHITE}" stroke="{INK}" stroke-width="1.4"/>')
    o.append(line((204, 224), (204, 258), sw=1.4)); o.append(line((232, 224), (232, 258), sw=1.4))
    o.append(f'<rect x="206" y="210" width="24" height="8" fill="{GOLD}" opacity=".8"/>')
    o += plant(118, 262, .9)
    o.append(text(456, 292, 'soft lamp, low light', size=12, fill=CLAY, family=SERIF, weight=400, extra='font-style="italic"'))
    return frame('Quiet room', clip(o))

def isa(cx, cy, s=1.0, col=WHITE):
    """Simplified accessibility pictogram (seated figure)."""
    return [f'<circle cx="{cx+1*s:.1f}" cy="{cy-15*s:.1f}" r="{3.2*s:.1f}" fill="{col}"/>',
            path(f'M{cx:.1f},{cy-10*s:.1f} L{cx:.1f},{cy+1*s:.1f} L{cx+9*s:.1f},{cy+1*s:.1f} L{cx+12*s:.1f},{cy+10*s:.1f}', stroke=col, sw=2.2*s),
            path(f'M{cx:.1f},{cy-5*s:.1f} L{cx+8*s:.1f},{cy-5*s:.1f}', stroke=col, sw=2.2*s),
            path(f'M{cx-4*s:.1f},{cy-4*s:.1f} A9,9 0 1 0 {cx+8*s:.1f},{cy+8*s:.1f}', stroke=col, sw=2*s)]

def wc():
    o = room()
    o += back_door(.32, .68, h=.82, fill=WHITE)
    # door opened slightly: inner gap
    o.append(poly([back(.62, 0), back(.68, 0), back(.68, .82), back(.62, .82)], fill='#EDEBE6', stroke=INK, sw=1.2))
    # sign plate
    sx, sy = back(.16, .62)
    o.append(f'<rect x="{sx-30:.1f}" y="{sy-22:.1f}" width="60" height="44" rx="5" fill="{INK}"/>')
    o += isa(sx - 4, sy + 2, 1.0)
    o.append(text(sx, sy + 38, 'Accessible', size=10, fill=MUTED)); o.append(text(sx, sy + 51, 'toilet', size=10, fill=MUTED))
    # grab rail glimpse + handle
    h = back(.6, .42); o.append(line((h[0] - 6, h[1]), (h[0] - 6, h[1] + 16), stroke=CLAY, sw=2.4))
    # wide door width marker
    a, b = back(.32, -.12), back(.68, -.12)
    o.append(line((a[0], a[1] + 6), (b[0], b[1] + 6), stroke=CLAY, sw=1.2))
    o.append(line((a[0], a[1]), (a[0], a[1] + 12), stroke=CLAY, sw=1.2)); o.append(line((b[0], b[1]), (b[0], b[1] + 12), stroke=CLAY, sw=1.2))
    o.append(text(320, a[1] + 24, 'wide door', size=12, fill=CLAY, family=SERIF, weight=400, extra='font-style="italic"'))
    return frame('Accessible toilet', clip(o))

def consult(n):
    o = room()
    o += back_door(.36, .64, h=.82, fill=WHITE)
    # frosted vision panel + number plate
    o.append(poly([back(.44, .5), back(.56, .5), back(.56, .74), back(.44, .74)], fill='#EEF0EE', stroke=MUTED, sw=1))
    px, py = back(.5, .92)
    o.append(f'<rect x="{px-34:.1f}" y="{py-13:.1f}" width="68" height="22" rx="4" fill="{INK}"/>')
    o.append(text(px, py + 3, f'Room {n}', size=11, fill=WHITE, weight=600))
    h = back(.6, .4); o.append(f'<circle cx="{h[0]:.1f}" cy="{h[1]:.1f}" r="2.8" fill="{CLAY}"/>')
    # seat outside the door
    x, y = floor(.2, .45)
    o += chair(x, y, .8)
    o += plant(560, 262, .9)
    o += arrow_floor([floor(.5, .02), floor(.5, .55), floor(.5, .9)])
    return frame(f'Consultation {n}', clip(o))

def lift():
    o = room()
    o += back_door(.28, .72, h=.84, fill='#EDEBE6', double=True)
    a, b = back(.28, .84), back(.72, .84)
    for side in (-1, 1):
        pass
    pnl = back(.8, .46)
    o.append(f'<rect x="{pnl[0]-8:.1f}" y="{pnl[1]-22:.1f}" width="16" height="40" rx="3" fill="{WHITE}" stroke="{INK}" stroke-width="1.4"/>')
    o.append(f'<circle cx="{pnl[0]:.1f}" cy="{pnl[1]-10:.1f}" r="3.6" fill="{CLAY}"/>')
    o.append(f'<circle cx="{pnl[0]:.1f}" cy="{pnl[1]+6:.1f}" r="3.6" fill="none" stroke="{INK}" stroke-width="1.2"/>')
    ind = back(.5, .93)
    o.append(f'<rect x="{ind[0]-28:.1f}" y="{ind[1]-10:.1f}" width="56" height="18" rx="3" fill="{INK}"/>')
    o.append(text(ind[0], ind[1] + 3.5, '0  ▲  1', size=10.5, fill=GOLD, weight=600))
    o.append(text(320, 292, 'lift to the first floor', size=12, fill=CLAY, family=SERIF, weight=400, extra='font-style="italic"'))
    return frame('Lift', clip(o))

def stairs():
    o = [f'<rect x="28" y="26" width="584" height="278" fill="#F8F6F2"/>']
    x0, y0, n, tw, rh = 120, 280, 9, 40, 22
    d = f'M60,{y0}'
    for k in range(n):
        d += f' L{x0 + k*tw},{y0 - k*rh} L{x0 + k*tw},{y0 - (k+1)*rh}'
    d += f' L{x0 + n*tw + 80},{y0 - n*rh} L{x0 + n*tw + 80},{y0} Z'
    o.append(path(d, fill=PAPER2, stroke=INK, sw=1.6))
    for k in range(n):  # contrasting nosings
        o.append(line((x0 + k*tw, y0 - (k+1)*rh), (x0 + k*tw + 12, y0 - (k+1)*rh), stroke=GOLD, sw=3.2))
    o.append(path(f'M{x0-30},{y0-60} L{x0 + (n-1)*tw},{y0 - n*rh - 38} L{x0 + n*tw + 80},{y0 - n*rh - 38}', stroke=INK, sw=2))
    for k in range(0, n, 2):
        o.append(line((x0 + k*tw, y0 - (k)*rh - 58 - 2*k*0), (x0 + k*tw, y0 - k*rh - 0 - 2), stroke=INK, sw=1.2))
    o.append(text(540, 78, 'First floor', size=12, fill=MUTED, family=SERIF, weight=400, extra='font-style="italic"'))
    o.append(text(170, 296, 'one flight · contrast edges · handrail', size=12, fill=CLAY, family=SERIF, weight=400, anchor='start', extra='font-style="italic"'))
    return frame('Stairs', clip(o))

def corridor(title, label='Waiting room', side='R'):
    o = room()
    o += side_door('L', .3, .5, h=.64, plate=None)
    o += side_door('R', .55, .78, h=.66, accent=True)
    p = wall('R', .665, .76)
    o.append(f'<rect x="{p[0]-30:.1f}" y="{p[1]-9:.1f}" width="60" height="15" rx="3" fill="{INK}"/>')
    o.append(text(p[0], p[1] + 2, label, size=8.5, fill=WHITE, weight=500))
    o += window_back(.3, .7, h1=.36, h2=.8)
    for d in (.15, .45, .75):  # soft ceiling lights
        a, b = floor(.44, d), floor(.56, d)
        y = lerp(F['t'], B['t'], d) + 6
        o.append(f'<rect x="{a[0]:.1f}" y="{y:.1f}" width="{b[0]-a[0]:.1f}" height="{3*scale_at(d)+1:.1f}" rx="1.5" fill="{GOLD}" opacity=".55"/>')
    o += arrow_floor([floor(.5, .02), floor(.52, .45), floor(.66, .66)])
    return frame(title, clip(o))

SCENES = {
    'entry': entry, 'ramp': ramp, 'hall': hall, 'reception': reception,
    'wait': lambda: seats_scene(None, 'Waiting room'), 'quiet': quiet, 'wc': wc, 'consult1': lambda: consult(1),
    **{f'seat{n}': (lambda n=n: seats_scene(n, f'Waiting seat {n}')) for n in range(1, 7)},
    # extras used for checkpoints without their own picture
    'lift': lift, 'stairs': stairs, 'corridor': lambda: corridor('Side corridor', 'Waiting room'),
    'upper': lambda: corridor('First floor corridor', 'Rooms 2–4'),
    'consult2': lambda: consult(2), 'consult3': lambda: consult(3), 'consult4': lambda: consult(4),
}

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name, fn in SCENES.items():
        with open(os.path.join(OUT, name + '.svg'), 'w') as f:
            f.write(fn())
    print('wrote', len(SCENES), 'illustrations to', os.path.abspath(OUT))
