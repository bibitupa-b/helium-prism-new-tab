export const WALLPAPER_KEY = "helium-tab-wallpaper";

const HEX_COLOR = /^#[\da-f]{6}$/i;
const MONOCHROME_ACCENT = { accentLight: "#2c2e2e", accentDark: "#e4e6e6" };

function isHexColor(value) {
  return typeof value === "string" && HEX_COLOR.test(value);
}

export function readWallpaper(stored) {
  let photo;

  try {
    photo = JSON.parse(stored);
  } catch {
    // An unreadable record falls back to the user's color or appearance.
  }

  if (
    typeof photo?.id === "string" &&
    /^[a-f0-9-]{36}$/.test(photo.id) &&
    typeof photo.preview === "string" &&
    /^data:image\/webp;base64,[a-z0-9+/=]+$/i.test(photo.preview)
  ) {
    const result = {
      id: photo.id,
      preview: photo.preview,
    };

    if (typeof photo.darkInk === "boolean") {
      result.darkInk = photo.darkInk;
    }

    if (typeof photo.inactive === "boolean") {
      result.inactive = photo.inactive;
    }

    if (isHexColor(photo.accentLight)) {
      result.accentLight = photo.accentLight.toLowerCase();
    }

    if (isHexColor(photo.accentDark)) {
      result.accentDark = photo.accentDark.toLowerCase();
    }

    return result;
  }
}

export function applyWallpaper(stored) {
  const root = document.documentElement;
  const photo = readWallpaper(stored);

  if (photo && !photo.inactive) {
    root.dataset.wallpaper = photo.id;

    if (typeof photo.darkInk === "boolean") {
      root.dataset.photoInk = photo.darkInk ? "dark" : "light";
    } else {
      delete root.dataset.photoInk;
    }

    if (photo.accentLight && photo.accentDark) {
      root.style.setProperty("--wallpaper-accent-light", photo.accentLight);
      root.style.setProperty("--wallpaper-accent-dark", photo.accentDark);
      root.dataset.hasWallpaperAccent = "true";
    } else {
      root.style.removeProperty("--wallpaper-accent-light");
      root.style.removeProperty("--wallpaper-accent-dark");
      delete root.dataset.hasWallpaperAccent;
    }

    root.style.backgroundImage = `url("${photo.preview}")`;
  } else {
    delete root.dataset.wallpaper;
    delete root.dataset.photoInk;
    delete root.dataset.hasWallpaperAccent;
    root.style.removeProperty("--wallpaper-accent-light");
    root.style.removeProperty("--wallpaper-accent-dark");
    root.style.removeProperty("background-image");
  }
}

const EQUAL_CONTRAST_LUMINANCE = 0.179;

export function useDarkInk(rgb) {
  const [r, g, b] = rgb.map((byte) => {
    const channel = byte / 255;

    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return r * 0.2126 + g * 0.7152 + b * 0.0722 > EQUAL_CONTRAST_LUMINANCE;
}

function rgbToHsl(rByte, gByte, bByte) {
  const r = rByte / 255;
  const g = gByte / 255;
  const b = bByte / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;

  if (delta === 0) {
    return { h: 0, s: 0, l };
  }

  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h;

  switch (max) {
    case r:
      h = (g - b) / delta + (g < b ? 6 : 0);
      break;

    case g:
      h = (b - r) / delta + 2;
      break;

    default:
      h = (r - g) / delta + 4;
  }

  return { h: h * 60, s, l };
}

function hslToHex(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;

  if (h < 60) {
    [r, g, b] = [c, x, 0];
  } else if (h < 120) {
    [r, g, b] = [x, c, 0];
  } else if (h < 180) {
    [r, g, b] = [0, c, x];
  } else if (h < 240) {
    [r, g, b] = [0, x, c];
  } else if (h < 300) {
    [r, g, b] = [x, 0, c];
  } else {
    [r, g, b] = [c, 0, x];
  }

  const toHex = (value) =>
    Math.round(Math.min(255, Math.max(0, (value + m) * 255)))
      .toString(16)
      .padStart(2, "0");

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// Extracts contrast-safe light and dark UI accent colors from sampled RGBA pixels.
export function extractAccentFromPixels(pixels) {
  const bucketCount = 24;
  const buckets = Array.from({ length: bucketCount }, () => ({
    weight: 0,
    sin: 0,
    cos: 0,
    sat: 0,
  }));

  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255;

    if (alpha < 0.25) {
      continue;
    }

    const { h, s, l } = rgbToHsl(pixels[i], pixels[i + 1], pixels[i + 2]);

    if (s < 0.14 || l < 0.12 || l > 0.88) {
      continue;
    }

    const midtoneBoost = Math.max(0.15, 1 - Math.abs(l - 0.5) * 1.4);
    const weight = alpha * s * s * midtoneBoost;
    const index = Math.floor((((h % 360) + 360) % 360) / (360 / bucketCount)) % bucketCount;
    const radians = (h * Math.PI) / 180;
    const bucket = buckets[index];

    bucket.weight += weight;
    bucket.sin += Math.sin(radians) * weight;
    bucket.cos += Math.cos(radians) * weight;
    bucket.sat += s * weight;
  }

  let best = buckets[0];

  for (const bucket of buckets) {
    if (bucket.weight > best.weight) {
      best = bucket;
    }
  }

  if (best.weight < 0.05) {
    return { ...MONOCHROME_ACCENT };
  }

  const meanHue = ((Math.atan2(best.sin, best.cos) * 180) / Math.PI + 360) % 360;
  const meanSat = best.sat / best.weight;
  const lightSat = Math.min(0.78, Math.max(0.45, meanSat));
  const darkSat = Math.min(0.84, Math.max(0.42, meanSat));

  return {
    accentLight: hslToHex(meanHue, lightSat, 0.36),
    accentDark: hslToHex(meanHue, darkSat, 0.76),
  };
}
