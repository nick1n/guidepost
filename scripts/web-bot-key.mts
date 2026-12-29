import { createPrivateKey, createPublicKey } from "node:crypto";
import { readFileSync } from "node:fs";

export const privatePath = "local-data/web-bot-auth/private.pem";
export const directoryPath = "static/.well-known/http-message-signatures-directory";

export function loadSigningKey() {
  const key = createPrivateKey(readFileSync(privatePath, "utf8"));
  const publicKey = createPublicKey(key).export({ format: "jwk" });
  const directory = JSON.parse(readFileSync(directoryPath, "utf8"));
  if (
    key.asymmetricKeyType !== "ed25519" ||
    !directory.keys.some((entry: JsonWebKey) => entry.kty === publicKey.kty && entry.crv === publicKey.crv && entry.x === publicKey.x)
  )
    throw new Error("Private key does not match the public signature directory.");
  return key;
}
