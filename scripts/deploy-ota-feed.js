import { resolve } from "node:path";
import {
  assertMonotonicFeedVersion,
  assertReleaseCrx,
  EXPECTED_APP_ID,
  normalizeReleaseVersion,
  parseSha256File,
  releaseUrlsForVersion,
  UPDATES_XML_URL,
  writeOtaPagesFiles,
} from "./ota-verify.js";

const RETRY_ATTEMPTS = 4;
const RETRY_DELAY_MS = 3000;

async function fetchWithRetry(url, fetchImpl) {
  let lastError;

  for (let attempt = 1; attempt <= RETRY_ATTEMPTS; attempt++) {
    try {
      const response = await fetchImpl(url, { redirect: "follow" });

      if (response.ok) {
        return response;
      }

      lastError = new Error(`HTTP ${response.status} fetching ${url}`);
    } catch (error) {
      lastError = error;
    }

    if (attempt < RETRY_ATTEMPTS) {
      await Bun.sleep(RETRY_DELAY_MS);
    }
  }

  throw lastError;
}

export async function buildVerifiedOtaFeed({
  targetTag,
  existingTags = [],
  pagesDir = resolve("pages"),
  expectedAppId = EXPECTED_APP_ID,
  expectedUpdateUrl = UPDATES_XML_URL,
  publishedAt = new Date().toISOString(),
  fetchImpl = globalThis.fetch,
}) {
  const { targetVersion } = assertMonotonicFeedVersion(targetTag, existingTags);
  const { crxUrl, crxShaUrl } = releaseUrlsForVersion(targetVersion);

  const [crxResponse, shaResponse] = await Promise.all([
    fetchWithRetry(crxUrl, fetchImpl),
    fetchWithRetry(crxShaUrl, fetchImpl),
  ]);

  const crxBytes = new Uint8Array(await crxResponse.arrayBuffer());
  const expectedSha = parseSha256File(await shaResponse.text());

  if (!expectedSha) {
    throw new Error(`Invalid SHA-256 checksum file at ${crxShaUrl}`);
  }

  const verified = assertReleaseCrx({
    crxBytes,
    expectedVersion: targetVersion,
    expectedAppId,
    expectedUpdateUrl,
  });

  if (verified.sha256 !== expectedSha) {
    throw new Error(
      `Published CRX SHA-256 mismatch: expected ${expectedSha}, got ${verified.sha256}`,
    );
  }

  await writeOtaPagesFiles({
    pagesDir,
    appId: verified.appId,
    version: targetVersion,
    publishedAt,
  });

  return verified;
}

if (import.meta.main) {
  const targetTag = process.env.RELEASE_TAG?.trim();

  if (!normalizeReleaseVersion(targetTag)) {
    throw new Error(`Expected RELEASE_TAG in vX.Y.Z format, got: ${targetTag || "(empty)"}`);
  }

  let existingTags = [];
  const rawExisting = process.env.EXISTING_RELEASE_TAGS?.trim();

  if (rawExisting) {
    existingTags = rawExisting.startsWith("[")
      ? JSON.parse(rawExisting).map((entry) =>
          typeof entry === "string" ? entry : (entry?.tagName ?? ""),
        )
      : rawExisting.split(/[\s,]+/).filter(Boolean);
  }

  const verified = await buildVerifiedOtaFeed({
    targetTag,
    existingTags,
    publishedAt: process.env.RELEASE_PUBLISHED_AT?.trim() || new Date().toISOString(),
  });

  console.log(
    `Verified published CRX v${verified.version} (appid: ${verified.appId}, sha256: ${verified.sha256.slice(0, 12)}…) and generated OTA Pages feed.`,
  );
}
