import {
  createHash,
  createPrivateKey,
  createPublicKey,
  createSign,
  createVerify,
} from "node:crypto";

const CRX3_MAGIC = Buffer.from("Cr24", "ascii");
const CRX3_VERSION = 3;
const SIGNED_DATA_PREFIX = Buffer.from("CRX3 SignedData\x00", "ascii");

const TAG_SIGNED_DATA_CRX_ID = (1 << 3) | 2;
const TAG_PROOF_PUBLIC_KEY = (1 << 3) | 2;
const TAG_PROOF_SIGNATURE = (2 << 3) | 2;
const TAG_HEADER_SHA256_WITH_RSA = (2 << 3) | 2;
const TAG_HEADER_SIGNED_DATA = (10000 << 3) | 2;

function encodeVarint(value) {
  const bytes = [];
  let remaining = value >>> 0;

  while (remaining >= 0x80) {
    bytes.push((remaining & 0x7f) | 0x80);
    remaining >>>= 7;
  }

  bytes.push(remaining);

  return Buffer.from(bytes);
}

function encodeLengthDelimited(tag, payload) {
  const data = Buffer.from(payload);

  return Buffer.concat([encodeVarint(tag), encodeVarint(data.length), data]);
}

function readVarint(buffer, offset) {
  let result = 0;
  let shift = 0;
  let pos = offset;

  while (pos < buffer.length) {
    const byte = buffer[pos++];
    result += (byte & 0x7f) * 2 ** shift;

    if ((byte & 0x80) === 0) {
      return { value: result, offset: pos };
    }

    shift += 7;

    if (shift > 35) {
      throw new Error("Invalid CRX3 varint");
    }
  }

  throw new Error("Unexpected end of CRX3 header");
}

function parseLengthDelimitedFields(buffer) {
  const fields = new Map();
  let offset = 0;

  while (offset < buffer.length) {
    const tagInfo = readVarint(buffer, offset);
    const wireType = tagInfo.value & 0x07;

    if (wireType !== 2) {
      throw new Error(`Unsupported CRX3 wire type: ${wireType}`);
    }

    const lenInfo = readVarint(buffer, tagInfo.offset);
    const start = lenInfo.offset;
    const end = start + lenInfo.value;

    if (end > buffer.length) {
      throw new Error("Truncated CRX3 protobuf field");
    }

    const list = fields.get(tagInfo.value) ?? [];
    list.push(buffer.subarray(start, end));
    fields.set(tagInfo.value, list);
    offset = end;
  }

  return fields;
}

export function extensionIdFromPublicKeyDer(publicKeyDer) {
  const digest = createHash("sha256").update(publicKeyDer).digest().subarray(0, 16);
  let id = "";

  for (const byte of digest) {
    id += String.fromCharCode(97 + (byte >> 4));
    id += String.fromCharCode(97 + (byte & 0x0f));
  }

  return id;
}

export function deriveExtensionId(privateKeyPem) {
  const privateKey = createPrivateKey(privateKeyPem);
  const publicKeyDer = createPublicKey(privateKey).export({ type: "spki", format: "der" });

  return extensionIdFromPublicKeyDer(publicKeyDer);
}

export function packCrx3(zipBytes, privateKeyPem) {
  const zip = Buffer.from(zipBytes);
  const privateKey = createPrivateKey(privateKeyPem);
  const publicKeyDer = createPublicKey(privateKey).export({ type: "spki", format: "der" });
  const crxId = createHash("sha256").update(publicKeyDer).digest().subarray(0, 16);

  const signedHeaderData = encodeLengthDelimited(TAG_SIGNED_DATA_CRX_ID, crxId);
  const signedDataLen = Buffer.alloc(4);
  signedDataLen.writeUInt32LE(signedHeaderData.length, 0);

  const signer = createSign("RSA-SHA256");
  signer.update(SIGNED_DATA_PREFIX);
  signer.update(signedDataLen);
  signer.update(signedHeaderData);
  signer.update(zip);
  const signature = signer.sign(privateKey);

  const proof = Buffer.concat([
    encodeLengthDelimited(TAG_PROOF_PUBLIC_KEY, publicKeyDer),
    encodeLengthDelimited(TAG_PROOF_SIGNATURE, signature),
  ]);

  const header = Buffer.concat([
    encodeLengthDelimited(TAG_HEADER_SHA256_WITH_RSA, proof),
    encodeLengthDelimited(TAG_HEADER_SIGNED_DATA, signedHeaderData),
  ]);

  const preamble = Buffer.alloc(12);
  CRX3_MAGIC.copy(preamble, 0);
  preamble.writeUInt32LE(CRX3_VERSION, 4);
  preamble.writeUInt32LE(header.length, 8);

  return {
    crx: Buffer.concat([preamble, header, zip]),
    appId: extensionIdFromPublicKeyDer(publicKeyDer),
  };
}

export function verifyCrx3(crxBytes) {
  const data = Buffer.from(crxBytes);

  if (data.length < 12 || !data.subarray(0, 4).equals(CRX3_MAGIC)) {
    throw new Error("Invalid CRX3 magic header");
  }

  const version = data.readUInt32LE(4);

  if (version !== CRX3_VERSION) {
    throw new Error(`Unsupported CRX version: ${version}`);
  }

  const headerLength = data.readUInt32LE(8);
  const headerStart = 12;
  const headerEnd = headerStart + headerLength;

  if (headerEnd > data.length) {
    throw new Error("Truncated CRX3 header");
  }

  const headerFields = parseLengthDelimitedFields(data.subarray(headerStart, headerEnd));
  const proofs = headerFields.get(TAG_HEADER_SHA256_WITH_RSA) ?? [];
  const signedDataList = headerFields.get(TAG_HEADER_SIGNED_DATA) ?? [];

  if (proofs.length === 0 || signedDataList.length !== 1) {
    throw new Error("Missing CRX3 proof or signed header data");
  }

  const signedHeaderData = signedDataList[0];
  const signedFields = parseLengthDelimitedFields(signedHeaderData);
  const crxIds = signedFields.get(TAG_SIGNED_DATA_CRX_ID) ?? [];

  if (crxIds.length !== 1 || crxIds[0].length !== 16) {
    throw new Error("Invalid CRX3 crx_id");
  }

  const proofFields = parseLengthDelimitedFields(proofs[0]);
  const publicKeyDer = (proofFields.get(TAG_PROOF_PUBLIC_KEY) ?? [])[0];
  const signature = (proofFields.get(TAG_PROOF_SIGNATURE) ?? [])[0];

  if (!publicKeyDer || !signature) {
    throw new Error("Incomplete CRX3 asymmetric proof");
  }

  const expectedId = createHash("sha256").update(publicKeyDer).digest().subarray(0, 16);

  if (!expectedId.equals(crxIds[0])) {
    throw new Error("CRX3 crx_id does not match public key");
  }

  const zip = data.subarray(headerEnd);
  const signedDataLen = Buffer.alloc(4);
  signedDataLen.writeUInt32LE(signedHeaderData.length, 0);

  const publicKey = createPublicKey({ key: publicKeyDer, format: "der", type: "spki" });
  const verifier = createVerify("RSA-SHA256");
  verifier.update(SIGNED_DATA_PREFIX);
  verifier.update(signedDataLen);
  verifier.update(signedHeaderData);
  verifier.update(zip);

  const valid = verifier.verify(publicKey, signature);

  if (!valid) {
    throw new Error("CRX3 RSA-SHA256 signature verification failed");
  }

  return {
    valid: true,
    version,
    appId: extensionIdFromPublicKeyDer(publicKeyDer),
    zipLength: zip.length,
  };
}

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function buildUpdatesXml({ appId, version, crxUrl }) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gupdate xmlns="http://www.google.com/update2/response" protocol="2.0">',
    `  <app appid="${escapeXml(appId)}">`,
    `    <updatecheck codebase="${escapeXml(crxUrl)}" version="${escapeXml(version)}" />`,
    "  </app>",
    "</gupdate>",
    "",
  ].join("\n");
}
