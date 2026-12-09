import { generateKeyPairSync } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { deriveExtensionId } from "./crx3.js";

const keyPath = resolve("crx-key.pem");

if (existsSync(keyPath)) {
  const existing = await Bun.file(keyPath).text();
  const appId = deriveExtensionId(existing);

  console.log(`Existing key found at ${keyPath}`);
  console.log(`Extension ID (appid): ${appId}`);
  console.log("Refusing to overwrite an existing signing key.");
  process.exit(0);
}

const { privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

await Bun.write(keyPath, privateKey);
const appId = deriveExtensionId(privateKey);

console.log(`Generated new RSA-2048 CRX3 signing key at: ${keyPath}`);
console.log(`Permanent Extension ID (appid): ${appId}`);
console.log("");
console.log("Next steps:");
console.log("1. Keep a secure offline backup of crx-key.pem (it is gitignored).");
console.log("2. Copy the full contents of crx-key.pem into GitHub:");
console.log("   Settings -> Secrets and variables -> Actions -> CRX_PRIVATE_KEY");
console.log("3. Enable GitHub Pages:");
console.log("   Settings -> Pages -> Build and deployment -> Source: GitHub Actions");
