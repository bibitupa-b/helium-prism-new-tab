import { createHash } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";
import { compareSemver } from "../src/lib/updater.js";
import { buildUpdatesXml, verifyCrx3 } from "./crx3.js";

export const REPO_SLUG = "bibitupa-b/helium-prism-new-tab";
export const PAGES_BASE_URL = "https://bibitupa-b.github.io/helium-prism-new-tab";
export const UPDATES_XML_URL = `${PAGES_BASE_URL}/updates.xml`;
export const EXPECTED_APP_ID = "mdggfngopaambloccjenlcicfjodkghd";

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIR_SIGNATURE = 0x02014b50;
const LOCAL_HEADER_SIGNATURE = 0x04034b50;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;

function findEocdOffset(zip) {
  const minOffset = Math.max(0, zip.length - 65_557);

  for (let offset = zip.length - 22; offset >= minOffset; offset--) {
    if (zip.readUInt32LE(offset) === EOCD_SIGNATURE) {
      return offset;
    }
  }

  throw new Error("ZIP end-of-central-directory record not found");
}

export function extractZipEntry(zipBytes, targetName) {
  const zip = Buffer.from(zipBytes);
  const eocdOffset = findEocdOffset(zip);
  const entryCount = zip.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = zip.readUInt32LE(eocdOffset + 16);
  let cursor = centralDirOffset;

  for (let index = 0; index < entryCount; index++) {
    if (cursor + 46 > zip.length || zip.readUInt32LE(cursor) !== CENTRAL_DIR_SIGNATURE) {
      throw new Error("Invalid ZIP central directory header");
    }

    const compressionMethod = zip.readUInt16LE(cursor + 10);
    const compressedSize = zip.readUInt32LE(cursor + 20);
    const nameLength = zip.readUInt16LE(cursor + 28);
    const extraLength = zip.readUInt16LE(cursor + 30);
    const commentLength = zip.readUInt16LE(cursor + 32);
    const localHeaderOffset = zip.readUInt32LE(cursor + 42);
    const nameStart = cursor + 46;
    const name = zip
      .subarray(nameStart, nameStart + nameLength)
      .toString("utf8")
      .replaceAll("\\", "/");

    cursor = nameStart + nameLength + extraLength + commentLength;

    if (name !== targetName) {
      continue;
    }

    if (
      localHeaderOffset + 30 > zip.length ||
      zip.readUInt32LE(localHeaderOffset) !== LOCAL_HEADER_SIGNATURE
    ) {
      throw new Error(`Invalid local header for ZIP entry: ${targetName}`);
    }

    const localNameLen = zip.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zip.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawData = zip.subarray(dataStart, dataStart + compressedSize);

    switch (compressionMethod) {
      case 0:
        return rawData;

      case 8:
        return inflateRawSync(rawData);

      default:
        throw new Error(`Unsupported ZIP compression method: ${compressionMethod}`);
    }
  }

  throw new Error(`ZIP entry not found: ${targetName}`);
}

export function assertReleaseCrx({
  crxBytes,
  expectedVersion,
  expectedAppId = EXPECTED_APP_ID,
  expectedUpdateUrl = UPDATES_XML_URL,
}) {
  const verified = verifyCrx3(crxBytes);

  if (verified.appId !== expectedAppId) {
    throw new Error(`CRX appId mismatch: expected ${expectedAppId}, got ${verified.appId}`);
  }

  const data = Buffer.from(crxBytes);
  const headerLength = data.readUInt32LE(8);
  const zipBytes = data.subarray(12 + headerLength);
  const manifestRaw = extractZipEntry(zipBytes, "manifest.json").toString("utf8");
  const manifest = JSON.parse(manifestRaw);

  if (manifest.version !== expectedVersion) {
    throw new Error(
      `CRX manifest version mismatch: expected ${expectedVersion}, got ${manifest.version}`,
    );
  }

  if (manifest.update_url !== expectedUpdateUrl) {
    throw new Error(
      `CRX manifest update_url mismatch: expected ${expectedUpdateUrl}, got ${manifest.update_url}`,
    );
  }

  return {
    appId: verified.appId,
    version: manifest.version,
    updateUrl: manifest.update_url,
    sha256: createHash("sha256").update(data).digest("hex"),
  };
}

export function normalizeReleaseVersion(tagOrVersion) {
  if (typeof tagOrVersion !== "string") {
    return "";
  }

  const cleaned = tagOrVersion.trim().replace(/^v/i, "");

  return SEMVER_RE.test(cleaned) ? cleaned : "";
}

export function assertMonotonicFeedVersion(targetTagOrVersion, existingTagsOrVersions = []) {
  const targetVersion = normalizeReleaseVersion(targetTagOrVersion);

  if (!targetVersion) {
    throw new Error(`Invalid target release version: ${targetTagOrVersion}`);
  }

  let highestExisting = "";

  for (const candidate of existingTagsOrVersions) {
    const version = normalizeReleaseVersion(candidate);

    if (!version) {
      continue;
    }

    if (!highestExisting || compareSemver(version, highestExisting) > 0) {
      highestExisting = version;
    }
  }

  if (highestExisting && compareSemver(targetVersion, highestExisting) < 0) {
    throw new Error(
      `Refusing to downgrade OTA feed: target ${targetVersion} is older than published ${highestExisting}`,
    );
  }

  return { targetVersion, highestExisting };
}

export function parseSha256File(text) {
  const match = String(text || "")
    .trim()
    .match(/^([a-f0-9]{64})\b/i);

  return match ? match[1].toLowerCase() : "";
}

export function releaseUrlsForVersion(version) {
  const tag = `v${version}`;
  const zipName = `helium-prism-new-tab-${version}.zip`;
  const crxName = `helium-prism-new-tab-${version}.crx`;

  return {
    tag,
    zipName,
    crxName,
    releaseUrl: `https://github.com/${REPO_SLUG}/releases/tag/${tag}`,
    crxUrl: `https://github.com/${REPO_SLUG}/releases/download/${tag}/${crxName}`,
    crxShaUrl: `https://github.com/${REPO_SLUG}/releases/download/${tag}/${crxName}.sha256`,
    zipUrl: `https://github.com/${REPO_SLUG}/releases/download/${tag}/${zipName}`,
  };
}

export function buildPagesIndexHtml({ version, tag, releaseUrl, crxUrl, zipUrl }) {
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
      <p>Self-hosted OTA update feed for Helium.</p>
      <ul>
        <li><a href="${crxUrl}">Download CRX (${version}) — auto-updating in Helium</a> <em>(Right-click &rarr; Save link as&hellip;, then drag onto helium://extensions)</em></li>
        <li><a href="${zipUrl}">Download ZIP (${version}) — unpacked</a></li>
        <li><a href="${releaseUrl}">GitHub Release Notes</a></li>
        <li><a href="./updates.xml">updates.xml</a> · <a href="./latest.json">latest.json</a></li>
      </ul>
    </main>
  </body>
</html>
`;
}

export async function writeOtaPagesFiles({
  pagesDir,
  appId,
  version,
  publishedAt = new Date().toISOString(),
}) {
  const { tag, releaseUrl, crxUrl, zipUrl } = releaseUrlsForVersion(version);

  await rm(pagesDir, { recursive: true, force: true });
  await mkdir(pagesDir, { recursive: true });

  await Bun.write(`${pagesDir}/updates.xml`, buildUpdatesXml({ appId, version, crxUrl }));

  const latestPayload = {
    version,
    tag,
    appId,
    publishedAt,
    releaseUrl,
    crxUrl,
    zipUrl,
  };

  await Bun.write(`${pagesDir}/latest.json`, `${JSON.stringify(latestPayload, null, 2)}\n`);
  await Bun.write(
    `${pagesDir}/index.html`,
    buildPagesIndexHtml({ version, tag, releaseUrl, crxUrl, zipUrl }),
  );
}
