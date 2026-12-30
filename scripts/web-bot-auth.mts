import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createInterface } from "node:readline/promises";

import { directoryPath, directoryUrl, keyThumbprint, loadSigningKey, privatePath } from "./web-bot-key.mts";

const usage = "pnpm web-bot-auth generate\npnpm web-bot-auth sign [challenge]\npnpm web-bot-auth directory";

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
  const key = loadSigningKey();
  console.log(sign(null, Buffer.from(challenge, "utf8"), key).toString("base64"));
}

function signDirectory() {
  const directory = readFileSync(directoryPath, "utf8");
  const key = loadSigningKey(directory);
  const digest = `sha-256=:${createHash("sha256").update(directory, "utf8").digest("base64")}:`;
  const created = Math.floor(Date.now() / 1000);
  const expires = created + 365 * 24 * 60 * 60;
  const params = `("@authority";req "content-digest");created=${created};expires=${expires};keyid="${keyThumbprint(key)}";alg="ed25519";tag="http-message-signatures-directory"`;
  const base = [`"@authority";req: ${new URL(directoryUrl).host}`, `"content-digest": ${digest}`, `"@signature-params": ${params}`].join(
    "\n",
  );
  const signature = sign(null, Buffer.from(base, "utf8"), key).toString("base64");
  console.log(`Content-Digest: ${digest}\nSignature-Input: sig1=${params}\nSignature: sig1=:${signature}:`);
}

try {
  const [command, challenge, ...extra] = process.argv.slice(2);
  if (command === "generate" && challenge === undefined) generate();
  else if (command === "directory" && challenge === undefined) signDirectory();
  else if (command === "sign" && !extra.length) signChallenge(challenge ?? (await readChallenge()));
  else if (command === "--help" || !command) console.log(usage);
  else throw new Error(usage);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
