import { createHash, createPrivateKey, createPublicKey, type KeyObject } from "node:crypto";
import { readFileSync } from "node:fs";

export const privatePath = "local-data/web-bot-auth/private.pem";
export const directoryPath = "static/.well-known/http-message-signatures-directory";
export const directoryUrl = "https://guidepost.gg/.well-known/http-message-signatures-directory";

export function keyThumbprint(key: KeyObject) {
  const { crv, kty, x } = createPublicKey(key).export({ format: "jwk" });
  // RFC 7638 requires lexicographic member order.
  return createHash("sha256").update(JSON.stringify({ crv, kty, x }), "utf8").digest("base64url");
}

export function loadSigningKey(directoryText = readFileSync(directoryPath, "utf8")) {
  const key = createPrivateKey(readFileSync(privatePath, "utf8"));
  const publicKey = createPublicKey(key).export({ format: "jwk" });
  const directory = JSON.parse(directoryText);
  if (
    key.asymmetricKeyType !== "ed25519" ||
    !directory.keys.some((entry: JsonWebKey) => entry.kty === publicKey.kty && entry.crv === publicKey.crv && entry.x === publicKey.x)
  )
    throw new Error("Private key does not match the public signature directory.");
  return key;
}
