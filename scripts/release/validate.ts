// Validates the release diff before the release PR opens and again after it merges.
// Exposes release metadata to subsequent GitHub Actions steps.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import semver from "semver";
import { checkChanges, cli, packages, readManifest, releaseInfo } from "./manifests.ts";

const base = process.argv[2];
assert(base, "Expected a base Git revision");
const previous: string = JSON.parse(
  execFileSync("git", ["show", `${base}:lerna.json`], { encoding: "utf8" }),
).version;
const { version, tag, peer } = releaseInfo(checkChanges(base));

assert(semver.gt(version, previous), `Expected a newer version than ${previous}`);
assert(semver.satisfies(version, peer), `CLI ${version} does not satisfy ${peer}`);
assert.equal(readManifest("www/package.json").private, true);

for (const file of packages) {
  const pkg = readManifest(file);
  assert(
    !pkg.private && pkg.publishConfig?.access === "public",
    `Unexpected visibility in ${file}`,
  );

  assert(pkg.name, `Missing package name in ${file}`);
  if (pkg.name.startsWith("@greenwood/plugin-")) {
    assert.equal(pkg.peerDependencies?.[cli], peer, `Incorrect CLI peer in ${file}`);
    assert.equal(pkg.devDependencies?.[cli], "workspace:*", `Missing workspace link in ${file}`);
  }
}

console.log(`Validated ${packages.length} packages: ${previous} -> ${version} (${tag})`);
if (process.env.GITHUB_OUTPUT) {
  for (const [key, value] of Object.entries({
    previous,
    version,
    tag,
    peer,
    count: packages.length,
  })) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
  }
}
