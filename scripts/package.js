import { existsSync } from "node:fs";
import { cp, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { buildUpdatesXml, packCrx3 } from "./crx3.js";

const REPO_SLUG = "bibitupa-b/helium-prism-new-tab";
const PAGES_BASE_URL = "https://bibitupa-b.github.io/helium-prism-new-tab";
const UPDATES_XML_URL = `${PAGES_BASE_URL}/updates.xml`;

async function zipDirectory(sourceDir, archivePath) {
  const files = (
    await Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: sourceDir, onlyFiles: true }))
  ).sort();

  await rm(archivePath, { force: true });

  const zipBinary = Bun.which("zip");

  if (zipBinary) {
    const zip = Bun.spawn([zipBinary, "-X", "-q", archivePath, ...files], {
      cwd: sourceDir,
      stdout: "inherit",
      stderr: "inherit",
    });

    if ((await zip.exited) !== 0) {
      throw new Error("Packaging failed while running zip");
    }

    return;
  }

  if (process.platform === "win32") {
    const ps = Bun.spawn(
      [
        "powershell.exe",
        "-NoProfile",
        "-Command",
        `Compress-Archive -Path "${sourceDir}\\*" -DestinationPath "${archivePath}" -Force`,
      ],
      { stdout: "inherit", stderr: "inherit" },
    );

    if ((await ps.exited) !== 0) {
      throw new Error("Packaging failed while running Compress-Archive");
    }

    return;
  }

  throw new Error("Packaging failed; install the zip command and retry");
}

async function writeSha256(filePath, filename) {
  const sha256 = new Bun.CryptoHasher("sha256")
    .update(await Bun.file(filePath).arrayBuffer())
    .digest("hex");

  await Bun.write(`${filePath}.sha256`, `${sha256}  ${filename}\n`);
}

async function resolvePrivateKey() {
  const fromEnv = process.env.CRX_PRIVATE_KEY?.trim();

  if (fromEnv) {
    return fromEnv;
  }

  const localKey = resolve("crx-key.pem");

  if (existsSync(localKey)) {
    return (await Bun.file(localKey).text()).trim();
  }

  return "";
}

function buildPagesIndexHtml({ version, tag, releaseUrl, crxUrl, zipUrl }) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Helium Prism New Tab — OTA Updates</title>
    <style>
      body {
        margin: 0;
        min-height: 100svh;
        display: grid;
        place-items: center;
        padding: 24px;
        background: #0e1123;
        color: #e3e5e5;
        font: 15px/1.6 system-ui, -apple-system, sans-serif;
      }
      main {
        max-width: 520px;
        padding: 28px;
        border-radius: 16px;
        background: rgba(21, 25, 50, 0.8);
        border: 1px solid rgba(189, 196, 255, 0.25);
      }
      h1 { margin: 0 0 8px; font-size: 20px; }
      p { margin: 0 0 16px; color: #c3c6c6; }
      ul { margin: 0; padding-left: 18px; }
      a { color: #bdc4ff; }
    </style>
  </head>
  <body>
    <main>
      <h1>Helium Prism New Tab (${tag})</h1>
      <p>Self-hosted OTA update feed for Helium and Chromium browsers.</p>
      <ul>
        <li><a href="${crxUrl}">Download CRX (${version}) — auto-updating</a> <em>(Right-click &rarr; Save link as&hellip;, then drag onto helium://extensions)</em></li>
        <li><a href="${zipUrl}">Download ZIP (${version}) — unpacked</a></li>
        <li><a href="${releaseUrl}">GitHub Release Notes</a></li>
        <li><a href="./updates.xml">updates.xml</a> · <a href="./latest.json">latest.json</a></li>
      </ul>
    </main>
  </body>
</html>
`;
}

const manifest = await Bun.file("dist/manifest.json").json();
const { version } = manifest;

if (!/^\d+\.\d+\.\d+$/.test(version)) {
  throw new Error("Expected a three-part release version in the manifest");
}

if (process.env.RELEASE_TAG && process.env.RELEASE_TAG !== `v${version}`) {
  throw new Error("Release tag must match the manifest version");
}

const tag = `v${version}`;
const zipName = `helium-prism-new-tab-${version}.zip`;
const crxName = `helium-prism-new-tab-${version}.crx`;
const zipArchive = resolve(`release/${zipName}`);

await mkdir("release", { recursive: true });
await zipDirectory(resolve("dist"), zipArchive);
await writeSha256(zipArchive, zipName);
console.log(`Packaged ${zipArchive}`);

const privateKey = await resolvePrivateKey();

if (!privateKey) {
  console.log("No CRX_PRIVATE_KEY or crx-key.pem found; skipped CRX3 & OTA feed generation.");
  process.exit(0);
}

const stagingDir = resolve("release/.crx-stage");
const stagingZip = resolve("release/.crx-stage.zip");
const crxArchive = resolve(`release/${crxName}`);
const pagesDir = resolve("pages");

try {
  await rm(stagingDir, { recursive: true, force: true });
  await cp(resolve("dist"), stagingDir, { recursive: true });

  const crxManifest = { ...manifest, update_url: UPDATES_XML_URL };
  await Bun.write(`${stagingDir}/manifest.json`, `${JSON.stringify(crxManifest, null, 2)}\n`);

  await zipDirectory(stagingDir, stagingZip);
  const zipBytes = new Uint8Array(await Bun.file(stagingZip).arrayBuffer());
  const { crx, appId } = packCrx3(zipBytes, privateKey);

  await Bun.write(crxArchive, crx);
  await writeSha256(crxArchive, crxName);
  console.log(`Packaged ${crxArchive} (appid: ${appId})`);

  const releaseUrl = `https://github.com/${REPO_SLUG}/releases/tag/${tag}`;
  const crxUrl = `https://github.com/${REPO_SLUG}/releases/download/${tag}/${crxName}`;
  const zipUrl = `https://github.com/${REPO_SLUG}/releases/download/${tag}/${zipName}`;

  await rm(pagesDir, { recursive: true, force: true });
  await mkdir(pagesDir, { recursive: true });

  await Bun.write(`${pagesDir}/updates.xml`, buildUpdatesXml({ appId, version, crxUrl }));

  const latestPayload = {
    version,
    tag,
    appId,
    publishedAt: new Date().toISOString(),
    releaseUrl,
    crxUrl,
    zipUrl,
  };

  await Bun.write(`${pagesDir}/latest.json`, `${JSON.stringify(latestPayload, null, 2)}\n`);
  await Bun.write(
    `${pagesDir}/index.html`,
    buildPagesIndexHtml({ version, tag, releaseUrl, crxUrl, zipUrl }),
  );

  console.log(`Generated GitHub Pages OTA feed in ${pagesDir}`);
} finally {
  await rm(stagingDir, { recursive: true, force: true });
  await rm(stagingZip, { force: true });
}
