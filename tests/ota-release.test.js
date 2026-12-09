import { afterEach, expect, test } from "bun:test";
import { createHash, generateKeyPairSync } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { deriveExtensionId, packCrx3 } from "../scripts/crx3.js";
import { buildVerifiedOtaFeed } from "../scripts/deploy-ota-feed.js";
import {
  assertMonotonicFeedVersion,
  assertReleaseCrx,
  UPDATES_XML_URL,
} from "../scripts/ota-verify.js";

const tempDirs = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    await rm(tempDirs.pop(), { recursive: true, force: true });
  }
});

// Builds a minimal valid single-file ZIP archive (stored or deflate) for testing CRX verification.
function makeZip(filename, content, { compress = true } = {}) {
  const nameBytes = Buffer.from(filename, "utf8");
  const plainBytes = Buffer.from(content, "utf8");
  const payload = compress ? deflateRawSync(plainBytes) : plainBytes;
  const method = compress ? 8 : 0;

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(payload.length, 18);
  local.writeUInt32LE(plainBytes.length, 22);
  local.writeUInt16LE(nameBytes.length, 26);

  const centralOffset = local.length + nameBytes.length + payload.length;
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(method, 10);
  central.writeUInt32LE(payload.length, 20);
  central.writeUInt32LE(plainBytes.length, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  central.writeUInt32LE(0, 42);

  const centralSize = central.length + nameBytes.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(centralOffset, 16);

  return Buffer.concat([local, nameBytes, payload, central, nameBytes, eocd]);
}

function makeTestKey() {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

  return { pem, appId: deriveExtensionId(pem) };
}

test("assertReleaseCrx validates signature, appId, manifest version, and update_url", () => {
  const keyA = makeTestKey();
  const keyB = makeTestKey();
  const manifest = JSON.stringify({
    manifest_version: 3,
    version: "1.2.1",
    update_url: UPDATES_XML_URL,
  });
  const zip = makeZip("manifest.json", manifest, { compress: true });
  const { crx } = packCrx3(zip, keyA.pem);

  const verified = assertReleaseCrx({
    crxBytes: crx,
    expectedVersion: "1.2.1",
    expectedAppId: keyA.appId,
    expectedUpdateUrl: UPDATES_XML_URL,
  });

  expect(verified.appId).toBe(keyA.appId);
  expect(verified.version).toBe("1.2.1");
  expect(verified.updateUrl).toBe(UPDATES_XML_URL);
  expect(verified.sha256).toHaveLength(64);

  expect(() =>
    assertReleaseCrx({
      crxBytes: crx,
      expectedVersion: "1.2.1",
      expectedAppId: keyB.appId,
      expectedUpdateUrl: UPDATES_XML_URL,
    }),
  ).toThrow("CRX appId mismatch");

  expect(() =>
    assertReleaseCrx({
      crxBytes: crx,
      expectedVersion: "1.2.2",
      expectedAppId: keyA.appId,
      expectedUpdateUrl: UPDATES_XML_URL,
    }),
  ).toThrow("CRX manifest version mismatch");

  const wrongUrlZip = makeZip(
    "manifest.json",
    JSON.stringify({ version: "1.2.1", update_url: "https://evil.example/updates.xml" }),
    { compress: false },
  );
  const { crx: wrongUrlCrx } = packCrx3(wrongUrlZip, keyA.pem);

  expect(() =>
    assertReleaseCrx({
      crxBytes: wrongUrlCrx,
      expectedVersion: "1.2.1",
      expectedAppId: keyA.appId,
      expectedUpdateUrl: UPDATES_XML_URL,
    }),
  ).toThrow("CRX manifest update_url mismatch");
});

test("assertMonotonicFeedVersion allows same or newer tags and rejects downgrades", () => {
  expect(assertMonotonicFeedVersion("v1.2.1", ["v1.2.0", "v1.2.1"])).toEqual({
    targetVersion: "1.2.1",
    highestExisting: "1.2.1",
  });

  expect(assertMonotonicFeedVersion("v1.3.0", ["v1.2.0", "v1.2.1"])).toEqual({
    targetVersion: "1.3.0",
    highestExisting: "1.2.1",
  });

  expect(() => assertMonotonicFeedVersion("v1.2.0", ["v1.2.1", "v1.1.0"])).toThrow(
    "Refusing to downgrade OTA feed",
  );

  expect(() => assertMonotonicFeedVersion("not-a-tag", ["v1.2.1"])).toThrow(
    "Invalid target release version",
  );
});

test("buildVerifiedOtaFeed verifies downloaded CRX and SHA-256 before writing Pages files", async () => {
  const key = makeTestKey();
  const zip = makeZip(
    "manifest.json",
    JSON.stringify({ version: "1.2.1", update_url: UPDATES_XML_URL }),
  );
  const { crx } = packCrx3(zip, key.pem);
  const sha = createHash("sha256").update(crx).digest("hex");
  const pagesDir = await mkdtemp(join(tmpdir(), "helium-ota-pages-"));
  tempDirs.push(pagesDir);

  const fetchGood = async (url) => {
    if (url.endsWith(".crx.sha256")) {
      return new Response(`${sha}  helium-prism-new-tab-1.2.1.crx\n`, { status: 200 });
    }

    return new Response(crx, { status: 200 });
  };

  const result = await buildVerifiedOtaFeed({
    targetTag: "v1.2.1",
    existingTags: ["v1.2.0", "v1.2.1"],
    pagesDir,
    expectedAppId: key.appId,
    publishedAt: "2026-12-09T11:00:00.000Z",
    fetchImpl: fetchGood,
  });

  expect(result.version).toBe("1.2.1");
  expect(result.sha256).toBe(sha);

  const updatesXml = await Bun.file(join(pagesDir, "updates.xml")).text();
  const latestJson = await Bun.file(join(pagesDir, "latest.json")).json();

  expect(updatesXml).toContain(`appid="${key.appId}"`);
  expect(updatesXml).toContain('version="1.2.1"');
  expect(latestJson.version).toBe("1.2.1");
  expect(latestJson.publishedAt).toBe("2026-12-09T11:00:00.000Z");

  const fetchBadSha = async (url) => {
    if (url.endsWith(".crx.sha256")) {
      return new Response(`${"0".repeat(64)}  helium-prism-new-tab-1.2.1.crx\n`, { status: 200 });
    }

    return new Response(crx, { status: 200 });
  };

  await expect(
    buildVerifiedOtaFeed({
      targetTag: "v1.2.1",
      existingTags: ["v1.2.1"],
      pagesDir,
      expectedAppId: key.appId,
      fetchImpl: fetchBadSha,
    }),
  ).rejects.toThrow("Published CRX SHA-256 mismatch");
});

test("package.js refuses release builds when CRX_PRIVATE_KEY is missing", async () => {
  const proc = Bun.spawn([process.execPath, "scripts/package.js"], {
    env: {
      ...process.env,
      CI: "true",
      REQUIRE_CRX: "1",
      CRX_PRIVATE_KEY: "",
    },
    stdout: "pipe",
    stderr: "pipe",
  });

  const stderr = await new Response(proc.stderr).text();
  const exitCode = await proc.exited;

  expect(exitCode).not.toBe(0);
  expect(stderr).toContain("CRX_PRIVATE_KEY is required");
});
