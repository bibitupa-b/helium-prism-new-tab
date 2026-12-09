import { Box, Camera, Mesh, Program, Renderer, Transform } from "ogl";

const VERTEX_SHADER = `
  attribute vec3 position;
  attribute vec3 normal;
  uniform mat4 modelViewMatrix;
  uniform mat4 projectionMatrix;
  uniform mat3 normalMatrix;
  varying vec3 vNormal;

  void main() {
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision mediump float;
  varying vec3 vNormal;
  uniform vec3 uHighlight;
  uniform vec3 uShadow;

  void main() {
    vec3 lightDir = normalize(vec3(0.5, 1.0, 1.0));
    float diff = max(dot(vNormal, lightDir), 0.0);
    vec2 pos = floor(gl_FragCoord.xy);
    float dither = mod(pos.x + pos.y, 2.0);
    float stepDiff = step(0.5, diff + (dither * 0.3 - 0.15));
    gl_FragColor = vec4(mix(uShadow, uHighlight, stepDiff), 1.0);
  }
`;

const SPEED_X = 0.0003;
const SPEED_Y = 0.0005;
const BASE_SIZE = 64;
const DISPLAY_SIZE = 96;

function isDarkSurface() {
  const root = document.documentElement;

  if (
    root.dataset.backdrop === "shimmer" &&
    root.dataset.shimmerMode === "oled" &&
    !root.dataset.wallpaper
  ) {
    return true;
  }

  if (root.dataset.photoInk === "light" || root.dataset.colorInk === "light") {
    return true;
  }

  if (root.dataset.photoInk === "dark" || root.dataset.colorInk === "dark") {
    return false;
  }

  if (root.dataset.theme === "dark") {
    return true;
  }

  if (root.dataset.theme === "light") {
    return false;
  }

  return matchMedia("(prefers-color-scheme: dark)").matches;
}

function parseCssColor(value) {
  const color = value.trim().toLowerCase();

  if (color.startsWith("#")) {
    const hex = color.slice(1);
    const full =
      hex.length === 3
        ? hex
            .split("")
            .map((part) => part + part)
            .join("")
        : hex;

    if (full.length === 6) {
      return [
        Number.parseInt(full.slice(0, 2), 16) / 255,
        Number.parseInt(full.slice(2, 4), 16) / 255,
        Number.parseInt(full.slice(4, 6), 16) / 255,
      ];
    }
  }

  const parts = color.match(/\d+(?:\.\d+)?/g);

  if (parts && parts.length >= 3) {
    return [
      Math.min(1, Number(parts[0]) / 255),
      Math.min(1, Number(parts[1]) / 255),
      Math.min(1, Number(parts[2]) / 255),
    ];
  }

  return null;
}

function mixRgb(color, target, amount) {
  return color.map((channel, index) => channel + (target[index] - channel) * amount);
}

function paletteForTheme() {
  const root = document.documentElement;
  const dark = isDarkSurface();
  const mode = root.dataset.accentMode;

  if (mode === "monochrome") {
    if (dark) {
      return {
        highlight: [1.0, 1.0, 1.0],
        shadow: [0.46, 0.46, 0.49],
      };
    }

    return {
      highlight: [0.36, 0.36, 0.39],
      shadow: [0.12, 0.12, 0.14],
    };
  }

  if (mode === "custom" || (mode === "wallpaper" && root.dataset.hasWallpaperAccent === "true")) {
    const rawAccent = getComputedStyle(root).getPropertyValue("--accent");
    const parsed = parseCssColor(rawAccent);

    if (parsed) {
      if (dark) {
        return {
          highlight: mixRgb(parsed, [1, 1, 1], 0.62),
          shadow: mixRgb(parsed, [0, 0, 0], 0.28),
        };
      }

      return {
        highlight: parsed,
        shadow: mixRgb(parsed, [0, 0, 0], 0.52),
      };
    }
  }

  if (dark) {
    return {
      highlight: [1.0, 1.0, 1.0],
      shadow: [0.5, 0.6, 0.9],
    };
  }

  return {
    highlight: [0.34, 0.42, 0.78],
    shadow: [0.08, 0.15, 0.44],
  };
}

export function startLogo3D(container) {
  if (!container) {
    return null;
  }

  const canvas = document.createElement("canvas");
  canvas.id = "app-3d";
  canvas.setAttribute("aria-hidden", "true");

  let renderer;

  try {
    renderer = new Renderer({
      canvas,
      width: BASE_SIZE,
      height: BASE_SIZE,
      dpr: Math.min(window.devicePixelRatio || 1, 2),
      alpha: true,
      antialias: true,
      powerPreference: "low-power",
    });
  } catch {
    return null;
  }

  canvas.style.width = `${DISPLAY_SIZE}px`;
  canvas.style.height = `${DISPLAY_SIZE}px`;

  const { gl } = renderer;

  if (!gl) {
    return null;
  }

  gl.clearColor(0, 0, 0, 0);

  const camera = new Camera(gl, { fov: 45, aspect: 1, near: 0.1, far: 100 });
  camera.position.set(0, 0, 10);

  const scene = new Transform();
  const group = new Transform();
  group.setParent(scene);

  const palette = paletteForTheme();
  const program = new Program(gl, {
    vertex: VERTEX_SHADER,
    fragment: FRAGMENT_SHADER,
    uniforms: {
      uHighlight: { value: palette.highlight },
      uShadow: { value: palette.shadow },
    },
  });

  const geometry = new Box(gl, { width: 0.5, height: 6, depth: 0.5 });

  for (let i = 0; i < 4; i++) {
    const mesh = new Mesh(gl, { geometry, program });
    mesh.rotation.z = (Math.PI / 4) * i;
    mesh.setParent(group);
  }

  container.classList.add("has-3d-logo");
  container.append(canvas);

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  let startTime = null;
  let stopped = false;

  function updateColors() {
    const next = paletteForTheme();
    program.uniforms.uHighlight.value = next.highlight;
    program.uniforms.uShadow.value = next.shadow;

    if (reducedMotion.matches) {
      renderer.render({ scene, camera });
    }
  }

  function animate(time) {
    if (stopped || document.hidden) {
      frame = 0;

      return;
    }

    if (startTime === null) {
      startTime = time;
    }

    const elapsed = (time - startTime) / 1000;
    const entranceDuration = 1.2;

    if (elapsed < entranceDuration) {
      const t = elapsed / entranceDuration;
      const bounce = 1 + 0.1 * Math.sin(t * Math.PI) * (1 - t);
      const scale = t < 1 ? t * bounce : 1;
      group.scale.set(scale, scale, scale);
    } else {
      group.scale.set(1, 1, 1);
    }

    group.rotation.y = time * SPEED_Y;
    group.rotation.x = time * SPEED_X;
    renderer.render({ scene, camera });
    frame = requestAnimationFrame(animate);
  }

  function syncRunState() {
    if (stopped) {
      return;
    }

    if (reducedMotion.matches) {
      cancelAnimationFrame(frame);
      frame = 0;
      group.scale.set(1, 1, 1);
      group.rotation.set(0.25, 0.4, 0);
      renderer.render({ scene, camera });

      return;
    }

    if (!document.hidden && !frame) {
      frame = requestAnimationFrame(animate);
    }
  }

  const themeObserver = new MutationObserver(updateColors);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [
      "data-theme",
      "data-color-ink",
      "data-photo-ink",
      "data-backdrop",
      "data-accent-mode",
      "data-has-wallpaper-accent",
      "data-shimmer-mode",
      "style",
    ],
  });

  const colorScheme = matchMedia("(prefers-color-scheme: dark)");
  colorScheme.addEventListener("change", updateColors);
  reducedMotion.addEventListener("change", syncRunState);
  document.addEventListener("visibilitychange", syncRunState);

  syncRunState();

  return {
    canvas,
    updateColors,
    stop() {
      stopped = true;
      cancelAnimationFrame(frame);
      themeObserver.disconnect();
      colorScheme.removeEventListener("change", updateColors);
      reducedMotion.removeEventListener("change", syncRunState);
      document.removeEventListener("visibilitychange", syncRunState);
      container.classList.remove("has-3d-logo");
      canvas.remove();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
