import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const OWNER = "src/engine/stock.ts";
const WRITE = "state.stock += 1;";
const RULE = {
  id: "stock",
  owner: [OWNER],
  match: String.raw`state\.stock \+=`,
  hook: "call grantStock / takeStock in src/engine/stock.ts",
};
const CONFIG = JSON.stringify([RULE]);
let tmp: string;
let source: string;

const put = (file: string, content: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kit-k877-"));
  source = path.join(tmp, "source");
  put(
    path.join(source, "components/example/component.json"),
    '{"name":"example","needs":[]}',
  );
  fs.copyFileSync(path.join(ROOT, "kit.mjs"), path.join(source, "kit.mjs"));
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@t",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      { cwd: source, encoding: "utf8" },
    );
  git("init", "-q");
  git("config", "core.autocrlf", "false");
  git("add", "-A");
  git("commit", "-qm", "b1");
  git("tag", "-a", "b1", "-m", "b1");
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

function check(files: Record<string, string>, cli = "installed") {
  const game = fs.mkdtempSync(path.join(tmp, "game-"));
  const checkout = path.join(source, "kit.mjs");
  const pull = spawnSync("node", [checkout, "pull", source, "b1", "example"], {
    cwd: game,
    encoding: "utf8",
  });
  expect(pull.status, pull.stderr).toBe(0);
  put(path.join(game, OWNER), "export {};\n");
  for (const [file, content] of Object.entries(files))
    put(path.join(game, file), content);
  return spawnSync(
    "node",
    [cli === "installed" ? path.join(game, "kit/kit.mjs") : checkout, "check"],
    { cwd: game, encoding: "utf8" },
  );
}

it.each(["installed", "checkout"])(
  "fails a write outside the owner with the %s CLI",
  (cli) => {
    const result = check(
      { "owners.json": CONFIG, "src/turn.ts": "\n" + WRITE },
      cli,
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      `src/turn.ts:2 stock (owner): ${RULE.hook}\n`,
    );
  },
);

it("allows a write in its owner file and skips the same sources as K675", () => {
  const result = check({
    "owners.json": CONFIG,
    [OWNER]: WRITE,
    "scripts/turn.ts": WRITE,
    "src/turn.spec.ts": WRITE,
    "src/tests/turn.ts": WRITE,
    "src/kit/turn.ts": WRITE,
  });
  expect(result.status).toBe(0);
  expect(result.stderr).toBe("");
});

it("allows nested files in an owner folder and scans similarly named siblings", () => {
  const config = JSON.stringify([{ ...RULE, owner: ["src/engine/"] }]);
  const files = { "owners.json": config, "src/engine/nested/stock.ts": WRITE };
  expect(check(files).status).toBe(0);
  const result = check({ ...files, "src/engine-extra/stock.ts": WRITE });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(
    "src/engine-extra/stock.ts:1 stock (owner): ",
  );
  expect(result.stderr).not.toContain("src/engine/nested/stock.ts");
});

it("accepts allow reasons on either line and fails a missing reason", () => {
  const result = check({
    "owners.json": CONFIG,
    "src/turn.ts": `${WRITE} // kit-allow stock: initialization\n// kit-allow stock: reset\n${WRITE}\n`,
  });
  expect(result.status).toBe(0);
  expect(result.stderr).toBe("");
  const missing = check({
    "owners.json": CONFIG,
    "src/turn.ts": `${WRITE} // kit-allow stock: \n`,
  });
  expect(missing.status).toBe(1);
  expect(missing.stderr).toContain(
    "src/turn.ts:1 stock (owner): kit-allow stock needs a reason",
  );
});

it("does not take an allow for a longer hyphenated id as one for its prefix", () => {
  const config = JSON.stringify([
    RULE,
    { ...RULE, id: "stock-extra", match: "state\\.extra \\+=" },
  ]);
  const other = check({
    "owners.json": config,
    "src/turn.ts": `${WRITE} // kit-allow stock-extra: x\n`,
  });
  expect(other.status).toBe(1);
  expect(other.stderr).toContain("src/turn.ts:1 stock (owner): ");
  const above = check({
    "owners.json": config,
    "src/turn.ts": `// kit-allow stock: init\n${WRITE} // kit-allow stock-extra: x\n`,
  });
  expect(above.status).toBe(0);
});

it("uses optional regex flags and reports all matches", () => {
  const config = JSON.stringify([{ ...RULE, flags: "gi" }]);
  const result = check({
    "owners.json": config,
    "src/turn.ts": `${WRITE.toUpperCase()}\n${WRITE}\n`,
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("src/turn.ts:1 stock (owner): ");
  expect(result.stderr).toContain("src/turn.ts:2 stock (owner): ");
});

it.each([
  ["{", "invalid JSON"],
  ["{}", "expected an array"],
  ...["id", "owner", "match", "hook"].map((field) => [
    JSON.stringify([{ ...RULE, [field]: undefined }]),
    `entry 1: ${field}`,
  ]),
  [JSON.stringify([{ ...RULE, match: "[" }]), "entry 1: invalid regex"],
  [
    JSON.stringify([{ ...RULE, id: "stock:extra" }]),
    "entry 1: id may hold only",
  ],
  [
    JSON.stringify([{ ...RULE, id: "stock.extra" }]),
    "entry 1: id may hold only",
  ],
  [JSON.stringify([{ ...RULE, flags: "invalid" }]), "entry 1: invalid regex"],
  [
    JSON.stringify([{ ...RULE, owner: ["src/renamed.ts"] }]),
    'entry 1: owner path does not exist: "src/renamed.ts"',
  ],
])("fails malformed owners.json %s", (config, message) => {
  const result = check({ "owners.json": config });
  expect(result.status).toBe(1);
  const errors = result.stderr.trim().split("\n");
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain(`owners.json: ${message}`);
});

it("allows the same write without owners.json", () => {
  const result = check({ "src/turn.ts": WRITE });
  expect(result.status).toBe(0);
  expect(result.stdout).toBe("kit ok at b1: example\n");
  expect(result.stderr).toBe("");
});
