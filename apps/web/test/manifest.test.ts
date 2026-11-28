// The web app manifest and its icons (Req 10.1).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Paths come from import.meta.dirname: under jsdom, `URL` is jsdom's, which
// node:url's fileURLToPath does not accept.
const webDir = join(import.meta.dirname, '..');
const publicDir = join(webDir, 'public');

interface ManifestIcon {
  readonly src: string;
  readonly sizes: string;
  readonly type: string;
}

interface Manifest {
  readonly name?: string;
  readonly short_name?: string;
  readonly start_url?: string;
  readonly display?: string;
  readonly theme_color?: string;
  readonly icons?: readonly ManifestIcon[];
}

const manifest = JSON.parse(readFileSync(join(publicDir, 'manifest.webmanifest'), 'utf8')) as Manifest;

// Width and height from a PNG's IHDR chunk, which always comes first.
function pngSize(bytes: Buffer): { width: number; height: number } {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!bytes.subarray(0, 8).equals(signature) || bytes.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('not a PNG');
  }
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe('manifest.webmanifest', () => {
  it('names the app On Hold, starts at the Start screen and opens standalone with a theme colour', () => {
    expect(manifest.name).toBe('On Hold');
    expect(manifest.short_name).toBe('On Hold');
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe('#1c1e21');
  });

  it('lists 192 and 512 pixel PNG icons whose files have those sizes', () => {
    const icons = manifest.icons ?? [];
    expect(icons.map((icon) => icon.sizes).sort()).toEqual(['192x192', '512x512']);
    for (const icon of icons) {
      expect(icon.type).toBe('image/png');
      const [width, height] = icon.sizes.split('x').map(Number);
      expect(pngSize(readFileSync(join(publicDir, icon.src))), icon.src).toEqual({ width, height });
    }
  });

  it('is linked from index.html with the same theme colour', () => {
    const html = readFileSync(join(webDir, 'index.html'), 'utf8');
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(html).toContain('<meta name="theme-color" content="#1c1e21" />');
  });
});
