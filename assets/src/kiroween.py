# Builds assets/kiroween.svg, the glowing Kiroween 2026 sign in the README. Run from the repository root:
# python3 assets/src/kiroween.py
import base64, re, sys, pathlib

W = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".")  # the repository root
A = W / 'assets'
font = base64.b64encode((A / 'src/fonts/archivo-latin-wght-normal.woff2').read_bytes()).decode()

# The Kiro ghost, without its square: the body and the two eyes from the logo.
kiro = (A / 'logos/kiro.svg').read_text()
paths = re.findall(r'<path d="([^"]+)"( fill="black")?', kiro)
ghost = [d for d, black in paths if not black and not d.startswith('M926.6 202.8H')]
eyes = [d for d, black in paths if black]

AMBER, PURPLE, GREEN, INK = '#f5a524', '#a66cff', '#2fd16a', '#0e1012'
WID, HEI = 1600, 400

css = f"""
@font-face{{font-family:'Archivo';src:url(data:font/woff2;base64,{font}) format('woff2');font-weight:100 900;}}
text{{font-family:'Archivo',system-ui,sans-serif}}
.sign{{animation:sign 9s infinite}}
@keyframes sign{{0%,9%{{opacity:.14}}10%{{opacity:1}}11%{{opacity:.3}}12.5%{{opacity:1}}13.5%{{opacity:.45}}15%,71%{{opacity:1}}71.6%{{opacity:.35}}72.3%,100%{{opacity:1}}}}
.halo{{animation:halo 9s infinite}}
@keyframes halo{{0%,9%{{opacity:0}}10%{{opacity:.95}}11%{{opacity:.2}}12.5%{{opacity:.95}}13.5%{{opacity:.3}}15%,71%{{opacity:.95}}71.6%{{opacity:.2}}72.3%,100%{{opacity:.95}}}}
.bolt{{fill:none;stroke:{AMBER};stroke-width:7;stroke-linejoin:round;stroke-linecap:round;opacity:0;animation:bolt 9s infinite}}
@keyframes bolt{{0%,6.5%{{opacity:0}}7%{{opacity:1}}8%{{opacity:.2}}8.8%{{opacity:1}}10%,100%{{opacity:0}}}}
.ghost{{animation:float 4.5s ease-in-out infinite}}
@keyframes float{{0%,100%{{transform:translateY(0)}}50%{{transform:translateY(-12px)}}}}
.aura{{transform-box:fill-box;transform-origin:center;animation:aura 4.5s ease-in-out infinite}}
@keyframes aura{{0%,100%{{opacity:.55;transform:scale(1)}}50%{{opacity:.9;transform:scale(1.08)}}}}
.run{{fill:none;stroke:{AMBER};stroke-width:5;stroke-linecap:round;stroke-dasharray:70 930;animation:run 6s linear infinite}}
.run2{{stroke:{PURPLE};animation-delay:-3s}}
@keyframes run{{from{{stroke-dashoffset:1000}}to{{stroke-dashoffset:0}}}}
.dot{{animation:dot 1.6s ease-in-out infinite}}
@keyframes dot{{0%,100%{{opacity:1}}50%{{opacity:.35}}}}
@media (prefers-reduced-motion:reduce){{*{{animation:none!important}}.bolt{{opacity:0}}}}
"""

grid = ''.join(f'<path d="M{x} 0V{HEI}" />' for x in range(40, WID, 40)) + \
       ''.join(f'<path d="M0 {y}H{WID}" />' for y in range(40, HEI, 40))

# a seam of short diagonal sutures under the sign
seam_y, seam_x0, seam_x1 = 290, 406, 1500
stitches = ''.join(f'<path d="M{x} {seam_y - 7}L{x + 10} {seam_y + 7}" />' for x in range(seam_x0, seam_x1, 26))

def neon(x, y, parts, size, spacing):
    """A neon sign: a wide glow, a tight glow and the lit tube, one tspan per coloured word."""
    t = f'x="{x}" y="{y}" font-size="{size}" font-weight="900" letter-spacing="{spacing}"'
    wide = ''.join(f'<tspan fill="{c}">{w}</tspan>' for w, c in parts)
    tight = ''.join(f'<tspan stroke="{c}">{w}</tspan>' for w, c in parts)
    tube = ''.join(f'<tspan stroke="{c}">{w}</tspan>' for w, c in parts)
    return (f'<text {t} filter="url(#wide)" class="halo">{wide}</text>'
            f'<text {t} fill="none" stroke-width="7" filter="url(#tight)" class="halo">{tight}</text>'
            f'<text {t} fill="#fff8ec" stroke-width="2.5" class="sign">{tube}</text>')

gx, gy, gs = 92, 92, 230  # the ghost: x, y, size
scale = gs / 800
ghost_g = (f'<g class="ghost"><g transform="translate({gx - 272 * scale:.1f} {gy - 202 * scale:.1f}) scale({scale:.4f})">'
           + ''.join(f'<path d="{d}" fill="#ffffff"/>' for d in ghost)
           + ''.join(f'<path d="{d}" fill="{INK}"/>' for d in eyes) + '</g></g>')

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WID} {HEI}" width="{WID}" height="{HEI}" role="img" aria-labelledby="t d">
<title id="t">Kiroween 2026</title>
<desc id="d">A glowing neon sign on a dark grid: the Kiro ghost floats on the left and throws a spark, and the sign KIROWEEN 2026 flickers on, KIROWEEN in amber and 2026 in purple. Below it, a green Frankenstein category badge and the words Built in Kiro, spec by spec. Lights run around the frame.</desc>
<defs>
<filter id="wide" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="16"/></filter>
<filter id="tight" x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="5"/></filter>
<filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<radialGradient id="auraG"><stop offset="0" stop-color="{PURPLE}" stop-opacity=".75"/><stop offset=".55" stop-color="{PURPLE}" stop-opacity=".18"/><stop offset="1" stop-color="{PURPLE}" stop-opacity="0"/></radialGradient>
<radialGradient id="warm" cx=".5" cy=".55" r=".6"><stop offset="0" stop-color="#2a1d0c" stop-opacity=".9"/><stop offset="1" stop-color="{INK}" stop-opacity="0"/></radialGradient>
<clipPath id="frame"><rect x="6" y="6" width="{WID - 12}" height="{HEI - 12}" rx="30"/></clipPath>
</defs>
<style>{css}</style>
<g clip-path="url(#frame)">
<rect width="{WID}" height="{HEI}" fill="{INK}"/>
<g stroke="#1a1d21" stroke-width="1">{grid}</g>
<ellipse cx="900" cy="210" rx="760" ry="230" fill="url(#warm)"/>
</g>
<rect x="6" y="6" width="{WID - 12}" height="{HEI - 12}" rx="30" fill="none" stroke="#2b2f35" stroke-width="3"/>
<rect x="6" y="6" width="{WID - 12}" height="{HEI - 12}" rx="30" pathLength="1000" class="run" filter="url(#soft)"/>
<rect x="6" y="6" width="{WID - 12}" height="{HEI - 12}" rx="30" pathLength="1000" class="run run2" filter="url(#soft)"/>
<circle cx="{gx + gs / 2:.0f}" cy="{gy + gs / 2:.0f}" r="{gs * 0.78:.0f}" fill="url(#auraG)" class="aura"/>
{ghost_g}
<path class="bolt" filter="url(#soft)" d="M296 150L334 128L318 172L362 146L348 192L398 166"/>
<text x="410" y="114" font-size="24" font-weight="700" letter-spacing="9" fill="#8d929a">AN ENTRY FOR</text>
{neon(404, 248, [('KIROWEEN ', AMBER), ('2026', PURPLE)], 116, 3)}
<g stroke="#3b4048" stroke-width="3" stroke-linecap="round">{stitches}</g>
<path d="M{seam_x0} {seam_y}H{seam_x1}" stroke="#2b2f35" stroke-width="2"/>
<g transform="translate({seam_x1 - 300} 316)">
<rect width="300" height="52" rx="26" fill="#0f2417" stroke="{GREEN}" stroke-width="2.5" filter="url(#soft)"/>
<circle cx="30" cy="26" r="7" fill="{GREEN}" class="dot"/>
<text x="50" y="34" font-size="22" font-weight="800" letter-spacing="4" fill="{GREEN}">FRANKENSTEIN</text>
</g>
<text x="410" y="352" font-size="28" font-weight="600" fill="#c9ccd1">Built in Kiro, spec by spec.</text>
</svg>
'''
(A / 'kiroween.svg').write_text(svg)
print('wrote', A / 'kiroween.svg', len(svg), 'bytes')
