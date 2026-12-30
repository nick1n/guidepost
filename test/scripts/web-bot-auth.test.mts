import { spawnSync } from "node:child_process";
import { createHash, createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it, onTestFinished } from "vitest";

const script = fileURLToPath(new URL("../../scripts/web-bot-auth.mts", import.meta.url));
const challenge = "shopify-web-bot-verify-v1|guidepost.example|2026-12-28T12:00:00Z|sample challenge";

async function generateKeys() {
  const cwd = await mkdtemp(join(tmpdir(), "guidepost-web-bot-auth-"));
  onTestFinished(() => rm(cwd, { recursive: true, force: true }));

  function run(args: string[], input?: string) {
    return spawnSync(process.execPath, [script, ...args], { cwd, encoding: "utf8", input });
  }

  const result = run(["generate"]);
  expect(result.status, result.stderr).toBe(0);
  return {
    run,
    privatePath: join(cwd, "local-data", "web-bot-auth", "private.pem"),
    publicPath: join(cwd, "static", ".well-known", "http-message-signatures-directory"),
  };
}

it("generates one public Ed25519 key and preserves the pair on repeated generation", async () => {
  const { run, privatePath, publicPath } = await generateKeys();
  const pem = await readFile(privatePath, "utf8");
  const directory = await readFile(publicPath, "utf8");
  const { keys } = JSON.parse(directory);

  expect(keys).toHaveLength(1);
  expect(keys[0]).toMatchObject({ kty: "OKP", crv: "Ed25519", x: createPublicKey(pem).export({ format: "jwk" }).x });
  expect(keys[0]).not.toHaveProperty("d");
  expect(run(["generate"]).status).toBeGreaterThan(0);
  expect(await readFile(privatePath, "utf8")).toBe(pem);
  expect(await readFile(publicPath, "utf8")).toBe(directory);
});

it("signs the exact challenge from stdin or a positional argument", async () => {
  const { run, publicPath } = await generateKeys();
  const { keys } = JSON.parse(await readFile(publicPath, "utf8"));
  const publicKey = createPublicKey({ key: keys[0], format: "jwk" });

  for (const result of [run(["sign"], `${challenge}\r\n`), run(["sign", challenge])]) {
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toMatch(/^[A-Za-z0-9+/]{86}==\n$/);
    expect(verify(null, Buffer.from(challenge, "utf8"), publicKey, Buffer.from(result.stdout, "base64"))).toBe(true);
  }
});

it("prints directory headers that verify against the published key and exact directory bytes", async () => {
  const { run, publicPath } = await generateKeys();
  const directory = await readFile(publicPath);
  const {
    keys: [{ crv, kty, x }],
  } = JSON.parse(directory.toString("utf8"));
  const thumbprint = createHash("sha256").update(JSON.stringify({ crv, kty, x }), "utf8").digest("base64url");
  const digest = `sha-256=:${createHash("sha256").update(directory).digest("base64")}:`;
  const before = Math.floor(Date.now() / 1000);
  const result = run(["directory"]);
  const after = Math.floor(Date.now() / 1000);
  expect(result.status, result.stderr).toBe(0);
  const [digestHeader, inputHeader, signatureHeader, end, ...extra] = result.stdout.split("\n");
  expect(digestHeader).toBe(`Content-Digest: ${digest}`);
  expect(end).toBe("");
  expect(extra).toHaveLength(0);

  const timestamps = inputHeader.match(/;created=(\d+);expires=(\d+);/);
  expect(timestamps).not.toBeNull();
  const created = Number(timestamps?.[1]);
  const expires = Number(timestamps?.[2]);
  expect(created).toBeGreaterThanOrEqual(before);
  expect(created).toBeLessThanOrEqual(after);
  expect(expires - created).toBe(365 * 24 * 60 * 60);
  const parameters = `("@authority";req "content-digest");created=${created};expires=${expires};keyid="${thumbprint}";alg="ed25519";tag="http-message-signatures-directory"`;
  expect(inputHeader).toBe(`Signature-Input: sig1=${parameters}`);

  const signature = signatureHeader.match(/^Signature: sig1=:([A-Za-z0-9+/]{86}==):$/);
  expect(signature).not.toBeNull();
  const base = ['"@authority";req: guidepost.gg', `"content-digest": ${digest}`, `"@signature-params": ${parameters}`].join("\n");
  const publicKey = createPublicKey({ key: { crv, kty, x }, format: "jwk" });
  expect(verify(null, Buffer.from(base, "utf8"), publicKey, Buffer.from(signature?.[1] ?? "", "base64"))).toBe(true);
});

it("rejects invalid challenges and keys that do not match the public directory", async () => {
  const { run, privatePath } = await generateKeys();
  const invalid = run(["sign", "unrelated challenge"]);
  expect(invalid.status).toBeGreaterThan(0);
  expect(invalid.stdout).toBe("");

  const { privateKey } = generateKeyPairSync("ed25519");
  await writeFile(privatePath, privateKey.export({ format: "pem", type: "pkcs8" }), "utf8");
  for (const mismatch of [run(["sign", challenge]), run(["directory"])]) {
    expect(mismatch.status).toBeGreaterThan(0);
    expect(mismatch.stderr).toContain("Private key does not match the public signature directory.");
    expect(mismatch.stdout).toBe("");
  }
});
