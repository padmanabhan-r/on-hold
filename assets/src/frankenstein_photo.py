# Builds assets/frankenstein-puppeteer.svg: the Frankenstein photo in its glowing frame. Run from the repository root:
# python3 assets/src/frankenstein_photo.py
import base64, sys, pathlib
sys.dont_write_bytecode = True  # no __pycache__ beside the sources
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from glow_frame import frame

W = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".")  # the repository root
A = W / 'assets'
jpg = base64.b64encode((A / 'frankenstein-puppeteer.jpg').read_bytes()).decode()
svg = frame(f'<image href="data:image/jpeg;base64,{jpg}" width="1600" height="900"/>', 1600, 900,
            title='Frankenstein, the puppeteer',
            desc='A stitched-together Frankenstein creature in a dark laboratory works marionette bars in both hands. '
                 'Hanging from the strings are puppets of the Twilio, ElevenLabs, Claude, AWS and React logos and an old '
                 'touch-tone telephone; the Kiro ghost is stitched onto its chest. A colour-shifting border glows and '
                 'turns around the picture, sparkles twinkle on it, embers rise and lightning flashes now and then.',
            embers_inside=True, flash=True, seed=11)
(A / 'frankenstein-puppeteer.svg').write_text(svg)
print('wrote', A / 'frankenstein-puppeteer.svg', len(svg), 'bytes')
