# A glowing frame for the README's pictures: a colour-shifting border that turns, a soft aura, twinkling sparkles,
# rising embers and an occasional lightning flash. Used by frankenstein.py and frankenstein_photo.py.
import math, random

AMBER, PURPLE, GREEN = '#f5a524', '#a66cff', '#2fd16a'
STAR = 'M0 -1Q0 0 1 0Q0 0 0 1Q0 0 -1 0Q0 0 0 -1Z'


def frame(content, w, h, *, title, desc, defs='', css='', pad=56, embers_inside=False, flash=False, seed=7):
    rnd = random.Random(seed)
    W, H = w + 2 * pad, h + 2 * pad
    cx, cy, R = W / 2, H / 2, W / 2
    fcss = f"""
.n-aura{{animation:n-aura 3.2s ease-in-out infinite}}
@keyframes n-aura{{0%,100%{{opacity:.55}}50%{{opacity:1}}}}
.n-run{{fill:none;stroke:#ffffff;stroke-width:4;stroke-linecap:round;stroke-dasharray:36 964;animation:n-run 5s linear infinite}}
@keyframes n-run{{from{{stroke-dashoffset:1000}}to{{stroke-dashoffset:0}}}}
.n-spark{{transform-box:fill-box;transform-origin:center;opacity:0;animation:n-tw 3s ease-in-out infinite}}
@keyframes n-tw{{0%{{transform:scale(0) rotate(0deg);opacity:0}}50%{{transform:scale(1) rotate(45deg);opacity:1}}100%{{transform:scale(0) rotate(90deg);opacity:0}}}}
.n-e{{opacity:0;animation:n-rise linear infinite}}
@keyframes n-rise{{0%{{transform:translate(0,0);opacity:0}}12%{{opacity:1}}80%{{opacity:.8}}100%{{transform:translate(var(--dx),var(--dy));opacity:0}}}}
.n-flash{{opacity:0;animation:n-flash 8s infinite}}
@keyframes n-flash{{0%,78%{{opacity:0}}78.6%{{opacity:.2}}79.4%{{opacity:0}}80.2%{{opacity:.13}}81.4%,100%{{opacity:0}}}}
@media (prefers-reduced-motion:reduce){{*{{animation:none!important}}.n-spark{{opacity:.8;transform:none}}.n-e,.n-flash{{opacity:0}}}}
"""
    fdefs = f"""
<linearGradient id="n-grad" gradientUnits="userSpaceOnUse" x1="{cx - R:.0f}" y1="{cy:.0f}" x2="{cx + R:.0f}" y2="{cy:.0f}">
<stop offset="0" stop-color="{AMBER}"/><stop offset=".33" stop-color="{PURPLE}"/><stop offset=".66" stop-color="{GREEN}"/><stop offset="1" stop-color="{AMBER}"/>
<animateTransform attributeName="gradientTransform" type="rotate" from="0 {cx:.0f} {cy:.0f}" to="360 {cx:.0f} {cy:.0f}" dur="6s" repeatCount="indefinite"/>
</linearGradient>
<filter id="n-blur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="20"/></filter>
<filter id="n-soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<clipPath id="n-clip"><rect x="{pad}" y="{pad}" width="{w}" height="{h}" rx="22"/></clipPath>
"""
    box = f'x="{pad}" y="{pad}" width="{w}" height="{h}" rx="22"'

    # sparkles round the border, a few bigger at the corners
    per = 2 * (w + h)
    sparks = []
    n = 34
    for i in range(n):
        t = (i + rnd.uniform(-.3, .3)) / n * per
        if t < w: x, y, nx, ny = pad + t, pad, 0, -1
        elif t < w + h: x, y, nx, ny = pad + w, pad + t - w, 1, 0
        elif t < 2 * w + h: x, y, nx, ny = pad + w - (t - w - h), pad + h, 0, 1
        else: x, y, nx, ny = pad, pad + h - (t - 2 * w - h), -1, 0
        off = rnd.uniform(-6, 22)
        sparks.append((x + nx * off, y + ny * off, rnd.uniform(11, 22)))
    for x, y in [(pad, pad), (pad + w, pad), (pad + w, pad + h), (pad, pad + h)]:
        sparks.append((x, y, 34))
    colours = ['#ffffff', AMBER, PURPLE, GREEN, '#ffffff']
    spark_svg = ''.join(
        f'<g transform="translate({x:.1f} {y:.1f}) scale({s:.1f})"><path d="{STAR}" fill="{colours[i % len(colours)]}" class="n-spark" '
        f'style="animation-delay:-{rnd.uniform(0, 3):.2f}s;animation-duration:{rnd.uniform(2.4, 3.8):.2f}s"/></g>'
        for i, (x, y, s) in enumerate(sparks))

    # embers: rising over the picture, or only in the margin round it
    embers = []
    for i in range(34 if embers_inside else 22):
        if embers_inside:
            x, y = pad + rnd.uniform(20, w - 20), pad + rnd.uniform(h * .45, h - 10)
            dy = -rnd.uniform(220, 420)
        else:
            side = rnd.choice(['l', 'r', 'b'])
            x = rnd.uniform(4, pad - 6) if side == 'l' else (rnd.uniform(pad + w + 6, W - 4) if side == 'r' else rnd.uniform(pad, pad + w))
            y = rnd.uniform(H * .5, H - 4) if side != 'b' else rnd.uniform(pad + h + 4, H - 4)
            dy = -rnd.uniform(140, 320)
        dx = rnd.uniform(-28, 28)
        dur = rnd.uniform(4.5, 8.5)
        embers.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rnd.uniform(2.2, 4.4):.1f}" fill="{rnd.choice([AMBER, AMBER, GREEN, PURPLE, "#fff2d6"])}" class="n-e" '
                      f'style="--dx:{dx:.0f}px;--dy:{dy:.0f}px;animation-duration:{dur:.2f}s;animation-delay:-{rnd.uniform(0, dur):.2f}s"/>')
    ember_svg = f'<g filter="url(#n-soft)">{"".join(embers)}</g>'

    flash_svg = f'<rect {box} fill="#ffffff" class="n-flash"/>' if flash else ''
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-labelledby="t d">
<title id="t">{title}</title>
<desc id="d">{desc}</desc>
<defs>{fdefs}{defs}</defs>
<style>{fcss}{css}</style>
<rect {box} fill="none" stroke="url(#n-grad)" stroke-width="34" filter="url(#n-blur)" class="n-aura"/>
<g clip-path="url(#n-clip)"><g transform="translate({pad} {pad})">{content}</g>{flash_svg}{ember_svg if embers_inside else ''}</g>
<rect {box} fill="none" stroke="url(#n-grad)" stroke-width="8"/>
<rect {box} pathLength="1000" class="n-run" filter="url(#n-soft)"/>
{'' if embers_inside else ember_svg}
{spark_svg}
</svg>'''
