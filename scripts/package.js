import { existsSync } from "node:fs";
import { cp, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { packCrx3 } from "./crx3.js";
import {
  assertReleaseCrx,
  EXPECTED_APP_ID,
  releaseUrlsForVersion,
  UPDATES_XML_URL,
  writeOtaPagesFiles,
} from "./ota-verify.js";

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

async function resolvePrivateKey({ allowLocalFile = true } = {}) {
  const fromEnv = process.env.CRX_PRIVATE_KEY?.trim();

  if (fromEnv) {
    return fromEnv;
  }

  if (allowLocalFile) {
    const localKey = resolve("crx-key.pem");

    if (existsSync(localKey)) {
      return (await Bun.file(localKey).text()).trim();
    }
  }

  return "";
}

const manifest = await Bun.file("dist/manifest.json").json();
const { version } = manifest;

if (!/^\d+\.\d+\.\d+$/.test(version)) {
  throw new Error("Expected a three-part release version in the manifest");
}

const releaseTag = process.env.RELEASE_TAG?.trim() || "";
const requireCrx = Boolean(releaseTag) || process.env.REQUIRE_CRX === "1";

if (releaseTag && releaseTag !== `v${version}`) {
  throw new Error("Release tag must match the manifest version");
}

const { zipName, crxName } = releaseUrlsForVersion(version);
const zipArchive = resolve(`release/${zipName}`);

await mkdir("release", { recursive: true });
await zipDirectory(resolve("dist"), zipArchive);
await writeSha256(zipArchive, zipName);
console.log(`Packaged ${zipArchive}`);

const privateKey = await resolvePrivateKey({ allowLocalFile: !process.env.CI });

if (!privateKey) {
  if (requireCrx) {
    throw new Error(
      "CRX_PRIVATE_KEY is required for release builds; refusing to publish without a signed CRX3.",
    );
  }

  console.log("No CRX_PRIVATE_KEY or crx-key.pem found; skipped CRX3 & OTA feed generation.");
  process.exit(0);
}

const stagingDir = resolve("release/.crx-stage");
const stagingZip = resolve("release/.crx-stage.zip");
const crxArchive = resolve(`release/${crxName}`);
const pagesDir = resolve("pages");
const expectedAppId = process.env.EXPECTED_APP_ID?.trim() || EXPECTED_APP_ID;

try {
  await rm(stagingDir, { recursive: true, force: true });
  await cp(resolve("dist"), stagingDir, { recursive: true });

  const crxManifest = { ...manifest, update_url: UPDATES_XML_URL };
  await Bun.write(`${stagingDir}/manifest.json`, `${JSON.stringify(crxManifest, null, 2)}\n`);

  await zipDirectory(stagingDir, stagingZip);
  const zipBytes = new Uint8Array(await Bun.file(stagingZip).arrayBuffer());
  const { crx, appId } = packCrx3(zipBytes, privateKey);

  if (requireCrx) {
    assertReleaseCrx({
      crxBytes: crx,
      expectedVersion: version,
      expectedAppId,
      expectedUpdateUrl: UPDATES_XML_URL,
    });
  }

  await Bun.write(crxArchive, crx);
  await writeSha256(crxArchive, crxName);
  console.log(`Packaged ${crxArchive} (appid: ${appId})`);

  await writeOtaPagesFiles({ pagesDir, appId, version });
  console.log(`Generated GitHub Pages OTA feed in ${pagesDir}`);
} finally {
  await rm(stagingDir, { recursive: true, force: true });
  await rm(stagingZip, { force: true });
}
