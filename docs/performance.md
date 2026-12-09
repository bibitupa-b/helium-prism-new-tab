# Startup Performance Baseline

Measured with `bun run metrics` (`scripts/metrics.js`) against the packaged extension in `dist/`.

## Baseline — v1.2.1

- Environment: Headless Chromium 159.0.8154.6 (`win32/x64`, `en-US`, `1440×900`)
- Release ZIP: **530.3 KiB**
- Unpacked `dist/`: **1713.3 KiB**
- Distinct HTTP(S) URLs requested on startup: **0**

| Default startup file             | Uncompressed size |
| -------------------------------- | ----------------: |
| `bootstrap.js`                   |          27.1 KiB |
| `index.html`                     |          12.8 KiB |
| `style.css`                      |          42.5 KiB |
| `assets/app.js` (+ split chunks) |         122.5 KiB |
| `assets/logo-3d-*.js`            |           8.8 KiB |
| `assets/shimmer-*.js`            |          20.1 KiB |
| **Total startup payload**        |     **233.9 KiB** |

| Metric (from navigation start) | First tab | Next 10: median | Next 10: p90 |
| ------------------------------ | --------: | --------------: | -----------: |
| First contentful paint         | 1068.0 ms |        186.0 ms |     284.0 ms |
| Load event end                 |  312.5 ms |        123.5 ms |     231.4 ms |

## Budgets (v1.3.0+)

- Critical path (`bootstrap.js` + `assets/app.js` entry): ≤ 90 KiB (currently 76.0 KiB)
- `style.css`: ≤ 55 KiB (currently 42.5 KiB)
- Startup remote HTTP(S) requests by default: **0**
- Zero layout shift on first paint (verified by e2e `pinned sites are on the page from its first paint without shifting it`)
