# Icons

Provenance of every icon file here. All of them are our own work, released with the repository under the Apache 2.0 licence. No other product's logo or artwork is used.

| File | Made from | How |
|---|---|---|
| `icon.svg` | Written by hand for this project | A graphite square with twelve amber dots in a ring around a white rounded rectangle: the pager ring on a menu node, the app's own motif. |
| `icon-192.png` | `icon.svg` | `rsvg-convert -w 192 -h 192 icon.svg -o icon-192.png` (librsvg 2.61.4) |
| `icon-512.png` | `icon.svg` | `rsvg-convert -w 512 -h 512 icon.svg -o icon-512.png` (librsvg 2.61.4) |
| `badge.svg` | Written by hand for this project | The same pager ring and node in white on a clear ground: the small monochrome mark a phone shows in its status bar beside the person-answered notification. |
| `badge-96.png` | `badge.svg` | `rsvg-convert -w 96 -h 96 badge.svg -o badge-96.png` (librsvg 2.61.4) |

If `icon.svg` or `badge.svg` changes, run its commands again from this folder so the PNGs match it.
