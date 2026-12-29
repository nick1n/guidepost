import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createInterface } from "node:readline/promises";

const privatePath = "local-data/web-bot-auth/private.pem";
const directoryPath = "static/.well-known/http-message-signatures-directory";
const usage = "pnpm web-bot-auth generate\npnpm web-bot-auth sign [challenge]";

function generate() {
  if (existsSync(privatePath) || existsSync(directoryPath))
    throw new Error("Refusing to overwrite an existing key or signature directory.");
  mkdirSync(dirname(privatePath), { recursive: true, mode: 0o700 });
  mkdirSync(dirname(directoryPath), { recursive: true });
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const directory = { keys: [publicKey.export({ format: "jwk" })] };
  writeFileSync(privatePath, privateKey.export({ format: "pem", type: "pkcs8" }), { flag: "wx", mode: 0o600, encoding: "utf8" });
  writeFileSync(directoryPath, JSON.stringify(directory, null, 2) + "\n", { flag: "wx", encoding: "utf8" });
  console.log(`Created ${directoryPath}. Keep ${privatePath} private and back it up securely.`);
}

async function readChallenge() {
  process.stdin.setEncoding("utf8");
  const lines = createInterface({ input: process.stdin });
  try {
    if (process.stdin.isTTY) console.error("Paste the Shopify ownership challenge and press Enter.");
    for await (const line of lines) return line;
    return "";
  } finally {
    lines.close();
  }
}

function signChallenge(challenge: string) {
  if (!/^shopify-web-bot-verify-v1\|[^\r\n]+$/.test(challenge)) throw new Error("Expected a Shopify Web Bot Auth ownership challenge.");
  const key = createPrivateKey(readFileSync(privatePath, "utf8"));
  const publicKey = createPublicKey(key).export({ format: "jwk" });
  const directory = JSON.parse(readFileSync(directoryPath, "utf8"));
  if (
    key.asymmetricKeyType !== "ed25519" ||
    !directory.keys.some((entry: JsonWebKey) => entry.kty === publicKey.kty && entry.crv === publicKey.crv && entry.x === publicKey.x)
  )
    throw new Error("Private key does not match the public signature directory.");
  console.log(sign(null, Buffer.from(challenge, "utf8"), key).toString("base64"));
}

try {
  const [command, challenge, ...extra] = process.argv.slice(2);
  if (command === "generate" && challenge === undefined) generate();
  else if (command === "sign" && !extra.length) signChallenge(challenge ?? (await readChallenge()));
  else if (command === "--help" || !command) console.log(usage);
  else throw new Error(usage);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
