# Builds assets/frankenstein.svg, the animated stack picture in the README. Run from the repository root: python3 assets/src/frankenstein.py
import base64, re, sys, pathlib
sys.dont_write_bytecode = True  # no __pycache__ beside the sources
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from glow_frame import frame

W = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".")  # the repository root
A = W / 'assets'
font = base64.b64encode((A / 'src/fonts/archivo-latin-wght-normal.woff2').read_bytes()).decode()

def logo(name, x, y, size):
    s = (A / 'logos' / f'{name}.svg').read_text()
    s = re.sub(r'<\?xml[^>]*\?>|<!--.*?-->', '', s, flags=re.S)
    root = re.search(r'<svg[^>]*>', s).group(0)
    vb = re.search(r'viewBox="([^"]+)"', root).group(1)
    fill = re.search(r'\sfill="([^"]+)"', root)
    inner = s[s.index(root) + len(root): s.rindex('</svg>')]
    inner = re.sub(r'<title>.*?</title>', '', inner)
    inner = re.sub(r'<style[^>]*>.*?</style>', '', inner, flags=re.S)
    inner = inner.replace('class="st0"', 'fill="#252F3E"').replace('class="st1"', 'fill="#FF9900" fill-rule="evenodd"')
    f = f' fill="{fill.group(1)}"' if fill and fill.group(1) != 'none' else ''
    return f'<svg x="{x}" y="{y}" width="{size}" height="{size}" viewBox="{vb}"{f}>{inner}</svg>'

def esc(t):
    return t.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')

PW, PH, GAP = 380, 200, 24
X0, Y0 = 206, 330
cols = [X0 + i * (PW + GAP) for i in range(3)]
rows = [Y0 + i * (PH + GAP) for i in range(2)]

patches = [
    ('THE OLD HEART', None, 'Phone menus', ['Touch-tone menus from the 1980s:', '“press 2 for billing, 1 for refunds”.']),
    ('THE NERVES', 'twilio', 'Twilio Voice', ['Dials the company, streams the audio', 'and presses keys mid-call.']),
    ('THE EARS AND VOICE', 'elevenlabs', 'ElevenLabs', ['Hears the menu as it plays; its voice', 'agents talk to the company’s bots.']),
    ('THE BRAIN', 'claude', 'Claude Sonnet 5.5', ['Picks the right key, names the map,', 'and tells a recording from a person.']),
    ('THE FACE', 'react', 'React + React Flow', ['A web app that draws the phone', 'menu as a map while you wait.']),
    ('THE SKELETON', 'aws', 'AWS', ['EC2, DynamoDB and CDK keep the', 'line open for as long as the hold.']),
]
# where each patch flies in from
starts = [(-260, -180, -14), (0, -320, 9), (280, -200, 16), (-300, 160, 11), (0, 300, -10), (300, 220, -15)]

css = [f"@font-face{{font-family:'Archivo';src:url(data:font/woff2;base64,{font}) format('woff2');font-weight:100 900;}}",
       "text{font-family:'Archivo',system-ui,sans-serif}",
       ".p{transform-box:fill-box;transform-origin:center}",
       ".edge{stroke:#1c1e21;stroke-width:4;animation:alive 10s infinite}",
       "@keyframes alive{0%,47%{stroke:#1c1e21}49%,94%{stroke:#2fd16a}100%{stroke:#1c1e21}}",
       ".bolt{fill:none;stroke:#f5a524;stroke-width:6;stroke-linejoin:round;opacity:0;animation:bolt 10s infinite;filter:url(#glow)}",
       "@keyframes bolt{0%,40%{opacity:0}41%{opacity:1}42.5%{opacity:.15}44%{opacity:1}46.5%{opacity:0}100%{opacity:0}}",
       ".flash{opacity:0;animation:flash 10s infinite}",
       "@keyframes flash{0%,40.5%{opacity:0}41.5%{opacity:.16}43%{opacity:0}44%{opacity:.12}46%{opacity:0}100%{opacity:0}}",
       ".k2{animation:k2 10s infinite}.k1{animation:k1 10s infinite}",
       "@keyframes k2{0%,50%{fill:#eceeec}51%,54%{fill:#f5a524}55%,100%{fill:#eceeec}}",
       "@keyframes k1{0%,55%{fill:#eceeec}56%,59%{fill:#f5a524}60%,100%{fill:#eceeec}}",
       ".pill{transform-box:fill-box;transform-origin:center;opacity:0;animation:pill 10s infinite}",
       "@keyframes pill{0%,60%{opacity:0;transform:scale(.6)}63%{opacity:1;transform:scale(1.07)}65%,94%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(1)}}",
       ".ring{transform-box:fill-box;transform-origin:center;animation:ring 1.2s infinite}",
       "@keyframes ring{0%{transform:scale(1);opacity:.9}100%{transform:scale(2.4);opacity:0}}",
       ".kiro{animation:kiro 10s infinite}",
       "@keyframes kiro{0%,38%{stroke:#5a5e64}40%,47%{stroke:#f5a524}50%,100%{stroke:#5a5e64}}"]

body = []
for i, ((role, lg, name, desc), (dx, dy, r)) in enumerate(zip(patches, starts)):
    x, y = cols[i % 3], rows[i // 3]
    a, b = 2 + i * 3, 9 + i * 3
    css.append(f"@keyframes in{i}{{0%,{a}%{{transform:translate({dx}px,{dy}px) rotate({r}deg);opacity:0}}"
               f"{b}%{{transform:translate(0,0) rotate(0);opacity:1}}94%{{transform:translate(0,0) rotate(0);opacity:1}}"
               f"100%{{transform:translate(0,0) rotate(0);opacity:0}}}}")
    g = [f'<g class="p" style="animation:in{i} 10s infinite cubic-bezier(.16,1,.3,1)">',
         f'<rect x="{x}" y="{y}" width="{PW}" height="{PH}" rx="14" fill="#ffffff" class="edge"/>',
         f'<text x="{x+28}" y="{y+40}" font-size="15" font-weight="800" letter-spacing="2" fill="#5f6369">{role}</text>']
    if lg:
        g.append(logo(lg, x + 28, y + 56, 52))
        g.append(f'<text x="{x+96}" y="{y+92}" font-size="28" font-weight="800" fill="#1c1e21">{esc(name)}</text>')
    else:
        g.append(f'<text x="{x+28}" y="{y+92}" font-size="28" font-weight="800" fill="#1c1e21">{esc(name)}</text>')
        # a touch-tone keypad
        keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#']
        kx, ky = x + 282, y + 16
        for k, label in enumerate(keys):
            cx, cy = kx + (k % 3) * 28, ky + (k // 3) * 28
            cls = ' class="k2"' if label == '2' else (' class="k1"' if label == '1' else '')
            g.append(f'<rect x="{cx}" y="{cy}" width="24" height="24" rx="5" fill="#eceeec" stroke="#1c1e21" stroke-width="2"{cls}/>')
            g.append(f'<text x="{cx+12}" y="{cy+18}" font-size="14" font-weight="700" text-anchor="middle" fill="#1c1e21">{label}</text>')
    for j, line in enumerate(desc):
        g.append(f'<text x="{x+28}" y="{y+146+j*26}" font-size="19" fill="#4a4e54">{esc(line)}</text>')
    g.append('</g>')
    body.append('\n'.join(g))

# stitches across the seams
stitches = []
seams_v = [cols[0] + PW + GAP / 2, cols[1] + PW + GAP / 2]
for sx in seams_v:
    for yy in range(Y0 + 18, rows[1] + PH - 6, 30):
        if abs(yy - (rows[0] + PH + GAP / 2)) < 26: continue
        stitches.append((sx - 17, yy - 7, sx + 17, yy + 7))
sy = rows[0] + PH + GAP / 2
for xx in range(X0 + 18, cols[2] + PW - 6, 30):
    if any(abs(xx - v) < 26 for v in seams_v): continue
    stitches.append((xx - 7, sy - 17, xx + 7, sy + 17))
n = len(stitches)
for j, (x1, y1, x2, y2) in enumerate(stitches):
    s = 24 + 15 * j / n
    css.append(f".s{j}{{opacity:0;animation:s{j} 10s infinite}}@keyframes s{j}{{0%,{s:.2f}%{{opacity:0}}{s+0.8:.2f}%{{opacity:1}}94%{{opacity:1}}100%{{opacity:0}}}}")
    body.append(f'<line class="s{j}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="#f5a524" stroke-width="4" stroke-linecap="round"/>')

# Kiro, the surgeon, and its lightning
kx, ky, kw, kh = 800 - 330, 196, 660, 76
kiro = [f'<rect x="{kx}" y="{ky}" width="{kw}" height="{kh}" rx="38" fill="#2a2d31" stroke-width="3" class="kiro"/>',
        logo('kiro', kx + 16, ky + 12, 52),
        f'<text x="{kx+84}" y="{ky+35}" font-size="26" font-weight="800" fill="#eceeec">Kiro, the surgeon</text>',
        f'<text x="{kx+84}" y="{ky+61}" font-size="18" fill="#b4b8bd">Specs, steering, hooks and property tests shaped every part</text>']
bolts = [f'M {kx+150} {ky+kh} L {kx+120} {ky+kh+22} L {kx+150} {ky+kh+30} L {cols[0]+190} {Y0}',
         f'M 800 {ky+kh} L 784 {ky+kh+20} L 812 {ky+kh+30} L {cols[1]+190} {Y0}',
         f'M {kx+kw-150} {ky+kh} L {kx+kw-122} {ky+kh+22} L {kx+kw-152} {ky+kh+30} L {cols[2]+190} {Y0}']

pill_x, pill_y = cols[2] + PW - 480, rows[1] + PH + 34
pill = [f'<g class="pill">',
        f'<rect x="{pill_x}" y="{pill_y}" width="480" height="62" rx="31" fill="#2fd16a" stroke="#1c1e21" stroke-width="3"/>',
        f'<circle cx="{pill_x+36}" cy="{pill_y+31}" r="9" fill="#1c1e21"/>',
        f'<circle cx="{pill_x+36}" cy="{pill_y+31}" r="9" fill="none" stroke="#1c1e21" stroke-width="3" class="ring"/>',
        f'<text x="{pill_x+60}" y="{pill_y+40}" font-size="25" font-weight="800" fill="#1c1e21">It’s alive. A person answered.</text>',
        '</g>']

grid = ''.join(f'<path d="M{x} 0V900" stroke="#24272b" stroke-width="1"/>' for x in range(0, 1601, 40)) + \
       ''.join(f'<path d="M0 {y}H1600" stroke="#24272b" stroke-width="1"/>' for y in range(0, 901, 40))

content = f'''<rect width="1600" height="900" fill="#1c1e21"/>
{grid}
<text x="90" y="96" font-size="46" font-weight="800" fill="#eceeec">Stitched from parts never meant to meet</text>
<text x="90" y="138" font-size="22" fill="#b4b8bd">Old phone menus, a live phone line, AI that listens, and a web page that draws the map.</text>
{''.join(kiro)}
{''.join(f'<path class="bolt" d="{d}"/>' for d in bolts)}
{''.join(body)}
{''.join(pill)}
<rect class="flash" width="1600" height="900" fill="#ffffff"/>'''
svg = frame(content, 1600, 900, title='On Hold, stitched together',
            desc="Six parts of On Hold's stack fly in as patches and are stitched together: touch-tone phone menus, Twilio Voice, ElevenLabs, Claude Sonnet 5.5, React with React Flow, and AWS. Lightning from Kiro, whose specs shaped every part, brings it to life, the keypad presses 2 then 1, and a green badge says a person answered. A colour-shifting border glows and turns around it, with twinkling sparkles and rising embers.",
            defs='<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>', css=''.join(css), seed=5)
(A / 'frankenstein.svg').write_text(svg)
print(len(svg), 'bytes,', n, 'stitches')
