"""תוכניות קומה ותוכניות דירה לנתוני הדוגמה (Porfira 5, בניינים A ו-B).
שרטוט אדריכלי סכמטי: קירות, דלתות, חלונות, ריהוט, שטחים ומידות. בניין B הוא תמונת מראה של A.
הרצה: python3 scripts/gen_demo_plans.py  (כותב ל-public/demo/plans)"""
import os

W, H = 1400, 1000
S = 50  # px למטר
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'demo', 'plans')
INK, WALL, THIN, FILL = '#1f2937', '#262626', '#6b7280', '#f6f7f9'


class P:
    def __init__(self, mirror):
        self.m = mirror
        self.o = []

    def x(self, x):
        return W - x if self.m else x

    def rect(self, x, y, w, h, **a):
        X = W - x - w if self.m else x
        self.o.append(f'<rect x="{X:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" {attrs(a)}/>')

    def line(self, x1, y1, x2, y2, **a):
        self.o.append(f'<line x1="{self.x(x1):.1f}" y1="{y1:.1f}" x2="{self.x(x2):.1f}" y2="{y2:.1f}" {attrs(a)}/>')

    def circle(self, cx, cy, r, **a):
        self.o.append(f'<circle cx="{self.x(cx):.1f}" cy="{cy:.1f}" r="{r}" {attrs(a)}/>')

    def text(self, x, y, s, size=15, weight=400, fill=INK, anchor='middle', mirror_ok=True):
        X = self.x(x) if mirror_ok else x
        self.o.append(f'<text x="{X:.1f}" y="{y:.1f}" font-size="{size}" font-weight="{weight}" fill="{fill}" text-anchor="{anchor}" font-family="Helvetica, Arial, sans-serif" letter-spacing="0.5">{s}</text>')

    def raw(self, s):
        self.o.append(s)

    # --- אלמנטים אדריכליים ---
    def wall(self, x1, y1, x2, y2, t=7):
        self.line(x1, y1, x2, y2, stroke=WALL, **{'stroke-width': t, 'stroke-linecap': 'square'})

    def gap(self, x, y, w, h):
        """פתח בקיר (מוחק את הקיר מתחת)"""
        self.rect(x, y, w, h, fill='#fff')

    def door(self, hx, hy, length, angle_from, angle_to):
        """דלת: כנף מהציר (hx,hy) וקשת הפתיחה. זוויות במעלות, 0=מזרח, 90=דרום"""
        import math
        def pt(a):
            r = math.radians(a)
            return hx + length * math.cos(r), hy + length * math.sin(r)
        ax, ay = pt(angle_from)
        bx, by = pt(angle_to)
        self.line(hx, hy, bx, by, stroke=INK, **{'stroke-width': 2})
        sweep = 1 if (angle_to - angle_from) % 360 < 180 else 0
        if self.m:
            sweep = 1 - sweep
        self.o.append(f'<path d="M {self.x(ax):.1f} {ay:.1f} A {length} {length} 0 0 {sweep} {self.x(bx):.1f} {by:.1f}" fill="none" stroke="{THIN}" stroke-width="1" stroke-dasharray="4 3"/>')

    def window_h(self, x1, x2, y):
        self.rect(x1, y - 7, x2 - x1, 14, fill='#fff', stroke=INK, **{'stroke-width': 1.2})
        self.line(x1, y, x2, y, stroke=INK, **{'stroke-width': 1})

    def window_v(self, x, y1, y2):
        self.rect(x - 7, y1, 14, y2 - y1, fill='#fff', stroke=INK, **{'stroke-width': 1.2})
        self.line(x, y1, x, y2, stroke=INK, **{'stroke-width': 1})

    def bed(self, x, y, w, h, head='top'):
        self.rect(x, y, w, h, fill='#fff', stroke=INK, **{'stroke-width': 1.5, 'rx': 3})
        if head == 'top':
            pw = (w - 12) / 2
            self.rect(x + 4, y + 4, pw, 16, fill='#fff', stroke=THIN, **{'stroke-width': 1, 'rx': 3})
            self.rect(x + 8 + pw, y + 4, pw, 16, fill='#fff', stroke=THIN, **{'stroke-width': 1, 'rx': 3})
            self.line(x, y + h * 0.38, x + w, y + h * 0.38, stroke=THIN, **{'stroke-width': 1})
        else:  # ראש המיטה בצד ימין/שמאל
            ph = (h - 12) / 2
            hx = x + w - 20 if head == 'right' else x + 4
            self.rect(hx, y + 4, 16, ph, fill='#fff', stroke=THIN, **{'stroke-width': 1, 'rx': 3})
            self.rect(hx, y + 8 + ph, 16, ph, fill='#fff', stroke=THIN, **{'stroke-width': 1, 'rx': 3})
            lx = x + w * 0.62 if head == 'right' else x + w * 0.38
            self.line(lx, y, lx, y + h, stroke=THIN, **{'stroke-width': 1})

    def sofa(self, x, y, w, h, back='bottom'):
        self.rect(x, y, w, h, fill='#fff', stroke=INK, **{'stroke-width': 1.5, 'rx': 4})
        if back == 'bottom':
            self.rect(x + 3, y + h - 12, w - 6, 9, fill=FILL, stroke=THIN, **{'stroke-width': 1, 'rx': 2})
        else:
            self.rect(x + 3, y + 3, w - 6, 9, fill=FILL, stroke=THIN, **{'stroke-width': 1, 'rx': 2})
        self.line(x + w / 2, y + 3, x + w / 2, y + h - 3, stroke=THIN, **{'stroke-width': 1})

    def table(self, cx, cy, r=20, chairs=4):
        import math
        for i in range(chairs):
            a = math.radians(45 + i * 360 / chairs)
            self.rect(cx + (r + 9) * math.cos(a) - 7, cy + (r + 9) * math.sin(a) - 7, 14, 14, fill='#fff', stroke=THIN, **{'stroke-width': 1, 'rx': 3})
        self.circle(cx, cy, r, fill='#fff', stroke=INK, **{'stroke-width': 1.5})

    def counter(self, x, y, w, h, vertical=False):
        self.rect(x, y, w, h, fill=FILL, stroke=INK, **{'stroke-width': 1.5})
        if vertical:
            self.rect(x + 5, y + h * 0.15, w - 10, 26, fill='#fff', stroke=THIN, **{'stroke-width': 1, 'rx': 3})
            for dy in (0.62, 0.8):
                for dx in (0.3, 0.7):
                    self.circle(x + w * dx, y + h * dy, 4.5, fill='none', stroke=THIN, **{'stroke-width': 1})
        else:
            self.rect(x + w * 0.12, y + 5, 30, h - 10, fill='#fff', stroke=THIN, **{'stroke-width': 1, 'rx': 3})
            for dx in (0.62, 0.78):
                for dy in (0.3, 0.7):
                    self.circle(x + w * dx, y + h * dy, 4.5, fill='none', stroke=THIN, **{'stroke-width': 1})

    def toilet(self, x, y):
        self.rect(x, y, 22, 9, fill='#fff', stroke=INK, **{'stroke-width': 1.2, 'rx': 2})
        self.o.append(f'<ellipse cx="{self.x(x + 11):.1f}" cy="{y + 22}" rx="10" ry="13" fill="#fff" stroke="{INK}" stroke-width="1.2"/>')

    def basin(self, x, y):
        self.rect(x, y, 30, 20, fill='#fff', stroke=INK, **{'stroke-width': 1.2, 'rx': 4})
        self.o.append(f'<ellipse cx="{self.x(x + 15):.1f}" cy="{y + 11}" rx="9" ry="6" fill="none" stroke="{THIN}" stroke-width="1"/>')

    def shower(self, x, y, w, h):
        self.rect(x, y, w, h, fill='#fff', stroke=INK, **{'stroke-width': 1.2})
        self.line(x, y, x + w, y + h, stroke=THIN, **{'stroke-width': 1})
        self.line(x + w, y, x, y + h, stroke=THIN, **{'stroke-width': 1})

    def wardrobe(self, x, y, w, h):
        self.rect(x, y, w, h, fill='#fff', stroke=INK, **{'stroke-width': 1.2})
        self.line(x, y, x + w, y + h, stroke=THIN, **{'stroke-width': 0.8})

    def room(self, x, y, name, w_m, h_m):
        self.text(x, y, name, 13, 700)
        self.text(x, y + 17, f'{w_m * h_m:.1f} m²', 12, 400, THIN)

    def balcony(self, x, y, w, h, label):
        self.rect(x, y, w, h, fill='url(#hatch)', stroke=INK, **{'stroke-width': 1.5})
        self.line(x, y + h - 4, x + w, y + h - 4, stroke=INK, **{'stroke-width': 1})
        self.text(x + w / 2, y + h / 2 + 4, label, 12, 700)
        self.text(x + w / 2, y + h / 2 + 20, f'{w / S * h / S:.1f} m²', 11, 400, THIN)

    def dim_h(self, x1, x2, y, label):
        self.line(x1, y, x2, y, stroke=THIN, **{'stroke-width': 1})
        for xx in (x1, x2):
            self.line(xx, y - 7, xx, y + 7, stroke=THIN, **{'stroke-width': 1})
            self.line(xx - 4, y + 4, xx + 4, y - 4, stroke=INK, **{'stroke-width': 1.5})
        self.text((x1 + x2) / 2, y - 6, label, 12, 400, THIN)


def attrs(a):
    return ' '.join(f'{k.replace("_", "-")}="{v}"' for k, v in a.items())


def floor(mirror, top, building):
    p = P(mirror)
    deep = 170 if top else 100  # מרפסת: 2 מ' בקומה טיפוסית, 3.4 מ' (מרפסת גג) בקומה העליונה
    bl = 'TERRACE' if top else 'BALCONY'
    # מרפסות
    p.balcony(280, 750, 240, deep, bl)
    p.balcony(600, 750, 220, deep, bl)
    p.balcony(1000, 750, 300, deep, bl)
    # מעטפת וגרעין
    p.rect(100, 150, 1200, 600, fill='none', stroke=WALL, **{'stroke-width': 12})
    p.rect(610, 150, 120, 110, fill=FILL, stroke='none')
    for i in range(9):
        p.line(610, 160 + i * 11, 730, 160 + i * 11, stroke=THIN, **{'stroke-width': 1})
    p.line(670, 160, 670, 255, stroke=INK, **{'stroke-width': 1.2})
    p.text(670, 214, 'STAIRS', 10, 700, INK)
    p.rect(738, 162, 56, 88, fill='#fff', stroke=INK, **{'stroke-width': 1.5})
    p.line(738, 162, 794, 250, stroke=THIN, **{'stroke-width': 1})
    p.line(794, 162, 738, 250, stroke=THIN, **{'stroke-width': 1})
    p.text(766, 272, 'LIFT', 10, 700, INK)
    p.wall(610, 150, 610, 260, 8)
    p.wall(730, 150, 730, 260, 8)
    p.wall(800, 150, 800, 260, 8)
    p.wall(100, 260, 610, 260, 8)
    p.wall(800, 260, 1300, 260, 8)
    p.text(355, 212, 'STORAGE', 12, 700, THIN)
    p.text(1050, 212, 'TECHNICAL', 12, 700, THIN)
    p.text(450, 302, 'CORRIDOR', 12, 700, THIN)
    p.text(1000, 302, 'CORRIDOR', 12, 700, THIN)
    # חזיתות הדירות למסדרון ומחיצות בין הדירות
    p.wall(100, 330, 1300, 330, 9)
    p.wall(520, 330, 520, 750, 10)
    p.wall(820, 330, 820, 750, 10)
    # כניסות לדירות
    for gx in (466, 526, 826):
        p.gap(gx, 324, 44, 12)
    p.door(510, 336, 42, 180, 90)
    p.door(528, 336, 40, 0, 90)
    p.door(828, 336, 40, 0, 90)

    # --- דירה 1: 2 חדרים ---
    p.wall(260, 330, 260, 470); p.wall(100, 470, 260, 470); p.gap(200, 466, 44, 9); p.door(244, 473, 42, 180, 90)
    p.toilet(118, 346); p.basin(190, 343); p.shower(106, 396, 70, 68)
    p.room(205, 418, 'BATH', 3.2, 2.8)
    p.counter(300, 337, 150, 30)
    p.wall(100, 520, 290, 520); p.wall(290, 520, 290, 750); p.gap(286, 530, 9, 44); p.door(294, 572, 40, 270, 180)
    p.window_v(100, 580, 700); p.window_h(130, 250, 750)
    p.bed(155, 590, 76, 100); p.wardrobe(106, 526, 28, 120)
    p.room(195, 708, 'BEDROOM', 3.8, 4.6)
    p.window_h(330, 500, 750); p.gap(440, 743, 0, 0)
    p.sofa(330, 690, 150, 40); p.rect(370, 640, 70, 32, fill='#fff', stroke=THIN, **{'stroke-width': 1, 'rx': 3})
    p.table(410, 470, 22)
    p.room(405, 402, 'LIVING / KITCHEN', 4.6, 5.4)

    # --- דירה 2: סטודיו ---
    p.wall(680, 330, 680, 470); p.wall(680, 470, 820, 470); p.gap(700, 466, 42, 9); p.door(742, 473, 40, 180, 90)
    p.toilet(700, 346); p.basin(770, 343); p.shower(744, 396, 70, 68)
    p.room(720, 418, 'BATH', 2.8, 2.8)
    p.counter(525, 395, 32, 150, vertical=True)
    p.window_h(560, 790, 750)
    p.bed(700, 560, 80, 100); p.sofa(570, 690, 110, 38); p.table(620, 470, 18, 2)
    p.room(625, 412, 'STUDIO', 6.0, 5.4)

    # --- דירה 3: 3 חדרים ---
    p.wall(960, 330, 960, 470); p.wall(1110, 330, 1110, 560); p.wall(960, 470, 1110, 470)
    p.gap(980, 466, 42, 9); p.door(1022, 473, 40, 180, 90)
    p.toilet(980, 346); p.basin(1050, 343); p.shower(1036, 396, 68, 68)
    p.room(1000, 418, 'BATH', 3.0, 2.8)
    p.wall(1110, 560, 1300, 560); p.gap(1120, 556, 42, 9); p.door(1120, 552, 40, 0, -90)
    p.window_v(1300, 380, 520)
    p.bed(1160, 400, 100, 80, head='right'); p.wardrobe(1116, 336, 110, 26)
    p.room(1215, 518, 'BEDROOM', 3.8, 4.6)
    p.wall(820, 540, 1010, 540); p.wall(1010, 540, 1010, 750); p.gap(1006, 550, 9, 44); p.door(1014, 592, 40, 270, 180)
    p.window_v(1300, 600, 700); p.window_h(850, 980, 750)
    p.bed(870, 585, 76, 100); p.wardrobe(826, 546, 28, 120)
    p.room(915, 708, 'BEDROOM', 3.8, 4.2)
    p.counter(965, 478, 140, 30)
    p.table(1060, 600, 22); p.sofa(1110, 690, 160, 40)
    p.window_h(1040, 1270, 750)
    p.room(1060, 668, 'LIVING / KITCHEN', 5.8, 4.4)
    p.text(860, 380, 'ENTRANCE', 10, 700, THIN)

    # מידות
    y0 = 750 + deep + 40
    p.dim_h(100, 520, y0, '8.40')
    p.dim_h(520, 820, y0, '6.00')
    p.dim_h(820, 1300, y0, '9.60')
    p.dim_h(100, 1300, y0 + 30, '24.00')

    # כותרת, קנה מידה וחץ צפון (לא משוקפים)
    head = []
    head.append(f'<text x="100" y="62" font-size="26" font-weight="700" fill="{INK}" font-family="Helvetica, Arial, sans-serif" letter-spacing="1">PORFIRA 5 — BUILDING {building}</text>')
    sub = 'FLOOR 4 · TERRACE FLOOR' if top else 'TYPICAL FLOOR · FLOORS 1–3'
    head.append(f'<text x="100" y="92" font-size="14" fill="{THIN}" font-family="Helvetica, Arial, sans-serif" letter-spacing="2">{sub} · KALAMARIA, THESSALONIKI</text>')
    head.append(f'<g transform="translate(1060 50)"><rect x="0" y="0" width="50" height="8" fill="{INK}"/><rect x="50" y="0" width="50" height="8" fill="#fff" stroke="{INK}"/><rect x="100" y="0" width="50" height="8" fill="{INK}"/><rect x="150" y="0" width="50" height="8" fill="#fff" stroke="{INK}"/>'
                f'<text x="0" y="26" font-size="11" fill="{THIN}" font-family="Helvetica, Arial, sans-serif">0</text><text x="100" y="26" font-size="11" fill="{THIN}" font-family="Helvetica, Arial, sans-serif" text-anchor="middle">2</text><text x="200" y="26" font-size="11" fill="{THIN}" font-family="Helvetica, Arial, sans-serif" text-anchor="middle">4 m</text></g>')
    head.append(f'<g transform="translate(1290 70)"><circle r="20" fill="none" stroke="{INK}"/><path d="M0 -16 L7 8 L0 3 L-7 8 Z" fill="{INK}"/><text y="40" font-size="12" font-weight="700" fill="{INK}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif">N</text></g>')
    return p.o, head


def dim_svg(x1, x2, y, label):
    q = P(False)
    q.dim_h(x1, x2, y, label)
    return q.o


DEFS = f'<defs><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#fbfbfc"/><line x1="0" y1="0" x2="0" y2="8" stroke="#e3e6ea" stroke-width="2"/></pattern></defs>'


def svg(body, vb=f'0 0 {W} {H}', w=W, h=H):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="{vb}">{DEFS}<rect x="-2000" y="-2000" width="6000" height="6000" fill="#fff"/>' + ''.join(body) + '</svg>'


# גבולות כל דירה (לפני שיקוף) לתוכניות הדירה
APTS = {1: (90, 316, 440, 560, '2 BEDROOM' if False else '2 ROOMS'), 2: (510, 316, 320, 560, 'STUDIO'), 3: (810, 316, 500, 560, '3 ROOMS')}

os.makedirs(OUT, exist_ok=True)
for b, mirror in (('A', False), ('B', True)):
    for top in (False, True):
        body, head = floor(mirror, top, b)
        name = f'porfira5-{b}-{"top" if top else "typical"}.svg'
        open(os.path.join(OUT, name), 'w').write(svg(body + head))
    # תוכנית לכל סוג דירה: אותו שרטוט, חתוך סביב הדירה, והשאר דהוי
    body, _ = floor(mirror, False, b)
    for n, (x, y, w, h, label) in APTS.items():
        X = W - x - w if mirror else x
        pad = 40
        vb = (X - pad, y - 90, w + 2 * pad, 750 + 100 + 70 - (y - 90))
        hole = 750 + 100 + 8 - y
        fade = (f'<path d="M{vb[0]} {vb[1]} h{vb[2]} v{vb[3]} h-{vb[2]} Z M{X} {y} v{hole} h{w} v-{hole} Z" fill="#fff" fill-opacity="0.82" fill-rule="evenodd"/>'
                f'<g transform="translate(0 0)">' + ''.join(dim_svg(X + 10, X + w - 10, 750 + 100 + 40, f'{(w - 20) / S:.2f}')) + '</g>')
        title = (f'<text x="{vb[0] + pad}" y="{vb[1] + 36}" font-size="22" font-weight="700" fill="{INK}" font-family="Helvetica, Arial, sans-serif">PORFIRA 5 · {b} · APT TYPE {n}</text>'
                 f'<text x="{vb[0] + pad}" y="{vb[1] + 60}" font-size="13" fill="{THIN}" font-family="Helvetica, Arial, sans-serif" letter-spacing="2">{label}</text>')
        open(os.path.join(OUT, f'porfira5-{b}-apt{n}.svg'), 'w').write(svg(body + [fade, title], f'{vb[0]} {vb[1]} {vb[2]} {vb[3]}', vb[2], vb[3]))
print('ok', sorted(os.listdir(OUT)))
