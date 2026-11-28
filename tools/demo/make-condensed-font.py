"""Makes a condensed copy of a font by squeezing every glyph horizontally (needs `pip install fonttools`).
Usage: python3 make-condensed-font.py <in.ttf> <out.ttf> <squeeze 0.4-0.9> <family name>"""
import sys
from fontTools.ttLib import TTFont
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen

src, dst, sx, family = sys.argv[1], sys.argv[2], float(sys.argv[3]), sys.argv[4]
f = TTFont(src); gs = f.getGlyphSet(); glyf = f['glyf']; hmtx = f['hmtx']
for name in f.getGlyphOrder():
    pen = TTGlyphPen(gs)
    try:
        gs[name].draw(TransformPen(pen, (sx, 0, 0, 1, 0, 0)))
    except Exception:
        continue
    glyf[name] = pen.glyph(); adv, lsb = hmtx[name]; hmtx[name] = (int(adv * sx), int(lsb * sx))
for n in f['name'].names:
    if n.nameID in (1, 4, 16): n.string = family
    if n.nameID == 6: n.string = family.replace(' ', '') + '-Regular'
f['head'].xMin = int(f['head'].xMin * sx); f['head'].xMax = int(f['head'].xMax * sx)
for t in ('kern', 'GPOS', 'GSUB', 'hdmx', 'VDMX', 'LTSH'):
    if t in f: del f[t]
f.save(dst)
