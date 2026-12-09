import { generateKeyPairSync } from "node:crypto";
import { expect, test } from "bun:test";
import {
  buildUpdatesXml,
  deriveExtensionId,
  packCrx3,
  verifyCrx3,
} from "../scripts/crx3.js";

function createTestPrivateKey() {
  return generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  }).privateKey;
}

test("packs and verifies a valid CRX3 archive with deterministic appId", () => {
  const privateKey = createTestPrivateKey();
  const payload = Buffer.from("PK\x03\x04test-zip-payload", "binary");

  const expectedAppId = deriveExtensionId(privateKey);
  const { crx, appId } = packCrx3(payload, privateKey);
  const verified = verifyCrx3(crx);

  expect(appId).toBe(expectedAppId);
  expect(appId).toMatch(/^[a-p]{32}$/);
  expect(crx.subarray(0, 4).toString("ascii")).toBe("Cr24");
  expect(crx.readUInt32LE(4)).toBe(3);
  expect(verified).toEqual({
    valid: true,
    version: 3,
    appId,
    zipLength: payload.length,
  });
});

test("rejects a tampered CRX3 payload", () => {
  const privateKey = createTestPrivateKey();
  const payload = Buffer.from("PK\x03\x04original-payload", "binary");
  const { crx } = packCrx3(payload, privateKey);

  const tampered = Buffer.from(crx);
  tampered[tampered.length - 1] ^= 0xff;

  expect(() => verifyCrx3(tampered)).toThrow("signature verification failed");
});

test("builds a valid Omaha 2.0 updates.xml manifest", () => {
  const xml = buildUpdatesXml({
    appId: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    version: "1.2.0",
    crxUrl: "https://github.com/bibitupa-b/helium-prism-new-tab/releases/download/v1.2.0/ext.crx",
  });

  expect(xml).toContain('protocol="2.0"');
  expect(xml).toContain('appid="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"');
  expect(xml).toContain('version="1.2.0"');
  expect(xml).toContain(
    'codebase="https://github.com/bibitupa-b/helium-prism-new-tab/releases/download/v1.2.0/ext.crx"',
  );
});
