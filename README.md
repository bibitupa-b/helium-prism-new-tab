# Helium Prism New Tab

![Helium Prism New Tab](docs/assets/helium-prism-readme.png)

**[Download latest release](https://github.com/bibitupa-b/helium-prism-new-tab/releases/latest)** · **[OTA Update Feed](https://bibitupa-b.github.io/helium-prism-new-tab/)**

A fast, zero-bloat New Tab extension for **Helium** (and Chromium 117+) — combining the **Helium Prism WebGL2 Shimmer**, an interactive **3D dithered Helium logo**, **10,000+ offline `!bangs`**, live search suggestions, quick-access tray, and 5 built-in productivity tools (**Inline Calculator**, **Quick Scratchpad**, **Synced Pomodoro Focus Timer**, **Opt-in Weather**, and **JSON Backup & Restore**).

---

## Showcase

### Clean Default Start Page (Dark + Prism Shimmer + 3D Logo + JetBrains Mono)

![Default Start Page](assets/showcase-main.png)

### Productivity Widgets (Pomodoro Focus Timer, Inline Calculator, Weather & Scratchpad)

![Productivity Widgets](assets/showcase-widgets.png)

### Customize Drawer (Widgets, Fonts, Appearance & JSON Backup)

![Customize Drawer](assets/showcase-customize.png)

---

## Features

### Search, Bangs & Instant Tools

- **Inline Search Calculator:** Evaluate arithmetic expressions right inside the search dropdown (e.g. `(1920 / 16) * 9`, `2 ^ 10`, `sqrt(144)`, `20% of 450`, or `= 0.1 + 0.2`) and press **Enter** to copy the result to clipboard. Built with a pure recursive-descent parser (zero `eval()`, strict MV3 CSP compliant).
- **10,000+ Offline `!bangs` & Live Suggestions:** Type `!` to autocomplete bangs locally from the bundled catalog (e.g. `!yt`, `!gh`, `!w`), or type normally for live suggestions. Press `/` or `Ctrl/Cmd+K` to focus search anytime.
- **Quick-Access Tray & Pinned Sites:** Switch the quick-access tray between **Recent / Auto** and your **Pinned sites** (all up to 8 shortcuts in a balanced frosted-glass grid), or toggle the search bar off completely when you prefer the browser omnibox.
- **Flexible Layout & Positioning:** Place the clock **above or below** the search bar, and adjust horizontal (`X`) and vertical (`Y`) UI offsets to frame personal wallpapers cleanly.

### Minimal Zero-Clutter Widgets (All Individually Toggleable)

- **Quick Scratchpad (`Alt+N`):** Slide-over monospace notepad with debounced autosave across open new tabs (`chrome.storage.local`), live word & character counter, **Copy**, and 2-step safe **Clear**.
- **Synced Focus / Pomodoro Timer:** Compact top-left pill (`25:00`) that expands on click with **Start/Pause**, **Reset**, **Focus/Break** mode switching, customizable durations (`5–90 min` / `1–30 min`), live tab-title countdown (`24:15 · Focus`), cross-tab timestamp sync, and a gentle optional Web Audio chime.
- **Privacy-First Weather (Off by Default):** Optional inline readout beside the date (`Tuesday, December 8 · 14°C Clear`). Zero network requests until enabled with a manual city; fetches via [Open-Meteo](https://open-meteo.com/) with 30-minute local caching, `°C`/`°F` selector, zero API keys, and zero geolocation.
- **JSON Backup & Restore:** 1-click **Export JSON** and schema-validated **Import JSON** in **Customize → Backup & restore** covering all preferences, pinned sites, fonts, widgets, and scratchpad notes _(note: personal wallpaper photos stored locally in OPFS are not included in v1 JSON backups and need to be re-selected after reinstalling)_.
- **GitHub OTA Auto-Updates & What’s New:** Signed **CRX3** builds auto-update natively via GitHub Pages (`updates.xml`). Unpacked installs stay strictly offline by default with a dismissible **Auto-update off** pill next to **Customize**, manual/opt-in daily checks in **Customize → Updates**, and a one-time offline **What’s new** modal after updates.

### Appearance & Performance

- **Helium Prism WebGL2 Shimmer, Color Styles & 3D Dithered Logo:** Ships out of the box with **Dark + Prism Shimmer + 3D Helium Logo + JetBrains Mono**, plus full color customization: **Prism**, **Monochrome**, **Match wallpaper** (adaptive accent extraction), **Custom** accent color, **OLED Black** (`#000000`) theme/shimmer, custom Shimmer base & highlight colors, Light/Dark/System, custom installed fonts, and 37 interface languages.
- **Zero-FOUC Startup:** Synchronous `bootstrap.js` paints the saved theme, font, wallpaper, and pinned sites before first paint.

---

## Installation

### Option 1: Signed `.crx` with GitHub OTA Auto-Updates (Verified on Helium)

1. Go to **[Releases](https://github.com/bibitupa-b/helium-prism-new-tab/releases/latest)**, **right-click** `helium-prism-new-tab-<version>.crx` and choose **Save link as…** to save it to disk.
   > **Important:** Do **not** left-click the `.crx` link directly — Chromium intercepts left-clicks on `.crx` links and shows `CRX_REQUIRED_PROOF_MISSING`. Always use **Right-click → Save link as…**.
2. Open `helium://extensions` and enable **Developer mode** (top-right toggle).
3. Drag and drop the saved `.crx` file onto the extensions page and click **Add extension**.
4. Open a new tab and confirm keeping the new-tab change.
5. Helium checks signed OTA updates from GitHub Pages (`updates.xml`, permanent Extension ID: `mdggfngopaambloccjenlcicfjodkghd`), or you can click **Update** on `helium://extensions` anytime to pull a new release immediately (note: GitHub Pages caches `updates.xml` for up to 10 minutes after a release).

> **Other Chromium browsers (Chrome, Edge, Brave):** On Windows and macOS, mainstream Chromium browsers typically restrict sideloaded off-store `.crx` packages unless managed by enterprise policy. Use **Option 2 (Unpacked `.zip`)** on those browsers. Native `.crx` OTA updates are verified on **Helium**.

> **Migrating from an unpacked ZIP install?** Export your setup first in **Customize → Backup & restore → Export JSON**, remove the unpacked extension, install the `.crx`, and import your JSON backup. Note that local **Personal photo** wallpapers are not included in v1 JSON backups, so keep your original image file handy if you use one.

### Option 2: Unpacked `.zip` (Manual / Other Chromium Browsers)

1. Download `helium-prism-new-tab-<version>.zip` from **[Releases](https://github.com/bibitupa-b/helium-prism-new-tab/releases/latest)** and extract it.
2. Open `helium://extensions` (or `chrome://extensions`) in your browser.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the extracted folder (or `dist/` when building from source).
5. Open a new tab and confirm keeping the new-tab change. You can check manually or enable daily release notifications in **Customize → Updates**.

_(For the full default typography, install [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono/releases) on your system, or pick any installed font in **Customize → Fonts**.)_

---

## Building from Source

Requires [Bun](https://bun.sh) 1.4.5+:

```bash
bun install --frozen-lockfile
bun run build
```

Other scripts:

- `bun run dev` — build, watch `src/`, and preview on `http://127.0.0.1:4173`
- `bun run lint` — run Oxlint (`--deny-warnings`)
- `bun test` — run unit & build tests
- `bun run package` — build and create release `.zip`, signed `.crx` (when `crx-key.pem` or `CRX_PRIVATE_KEY` is present), SHA-256 checksums, and OTA feed (`pages/`)
- `bun run crx:keygen` — generate a local RSA-2048 signing key (`crx-key.pem`, gitignored)

---

## Helium Prism Suite

Matching extensions built for a cohesive Helium browser setup:

- **[helium-prism-new-tab](https://github.com/bibitupa-b/helium-prism-new-tab)** — Start page with Prism Shimmer, 3D logo, bangs & productivity widgets
- **[helium-youtube-prism](https://github.com/bibitupa-b/helium-youtube-prism)** — Zero-blur ASCII-2 / TUI + Prism Shimmer + live distraction toggles for `youtube.com`
- **[helium-ytmusic-prism](https://github.com/bibitupa-b/helium-ytmusic-prism)** — Zero-blur ASCII-2 / TUI + Prism Shimmer + `ncmpcpp` queue for `music.youtube.com`

---

## License & Credits

- Built upon [exsesx/helium-new-tab](https://github.com/exsesx/helium-new-tab) (MIT License, Copyright © 2026 Oleh Vanin) with 3D logo, suggestions, and quick-access tray inspired by [mlemlabs/custom-helium-start](https://github.com/mlemlabs/custom-helium-start).
- Bundles the [Helium Prism](https://github.com/imputnet/helium-prism) WebGL Shimmer renderer and shaders (`GPL-3.0-only`) alongside [OGL](https://github.com/oframe/ogl) (`Unlicense`), so the built extension is distributed under **GPL-3.0-only** as a whole (see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
- Unofficial community project, not affiliated with or endorsed by Helium or imput.
