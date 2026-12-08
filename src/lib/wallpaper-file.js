import {
  applyWallpaper,
  extractAccentFromPixels,
  readWallpaper,
  WALLPAPER_KEY,
} from "./wallpaper.js";

let displayedUrl;

function hydrateLegacyAccent(id, image) {
  const root = document.documentElement;

  if (root.dataset.hasWallpaperAccent === "true") {
    return;
  }

  try {
    const saved = readWallpaper(localStorage.getItem(WALLPAPER_KEY));

    if (!saved || saved.id !== id || (saved.accentLight && saved.accentDark)) {
      return;
    }

    const size = 16;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");

    if (!context) {
      return;
    }

    context.drawImage(image, 0, 0, size, size);
    const pixels = context.getImageData(0, 0, size, size).data;
    const { accentLight, accentDark } = extractAccentFromPixels(pixels);
    const updated = JSON.stringify({ ...saved, accentLight, accentDark });

    localStorage.setItem(WALLPAPER_KEY, updated);
    applyWallpaper(updated);
  } catch {
    // Storage or canvas readback may be unavailable.
  }
}

export async function showWallpaperFile(id) {
  if (displayedUrl) {
    URL.revokeObjectURL(displayedUrl);
    displayedUrl = undefined;
  }

  if (!id) {
    return;
  }

  let url;

  try {
    const directory = await navigator.storage.getDirectory();
    const handle = await directory.getFileHandle(id);
    url = URL.createObjectURL(await handle.getFile());
    const image = new Image();
    image.src = url;
    await image.decode();

    const root = document.documentElement;

    if (root.dataset.wallpaper === id) {
      hydrateLegacyAccent(id, image);
      root.style.backgroundImage = `url("${url}")`;
      displayedUrl = url;
    }
  } catch {
    // The preview still works if browser storage was cleared or is unavailable.
  } finally {
    if (url && url !== displayedUrl) {
      URL.revokeObjectURL(url);
    }
  }
}
