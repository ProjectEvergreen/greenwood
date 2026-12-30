// Release scripts share these helpers to read package manifests, derive CLI peer ranges and npm dist-tags,
// and compare version bumps against a Git revision.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";

export const cli = "@greenwood/cli";
export const packages = globSync("packages/*/package.json").sort();

type Manifest = {
  version: string;
  name?: string;
  private?: boolean;
  publishConfig?: { access?: string };
  peerDependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

export type ReleaseInfo = {
  version: string;
  tag: "alpha" | "latest";
  peer: string;
};

export function readManifest(file: string): Manifest {
  return JSON.parse(readFileSync(file, "utf8"));
}

export function releaseInfo(version: string): ReleaseInfo {
  // Only stable versions and numbered alphas are published by Greenwood.
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-alpha\.(0|[1-9]\d*))?$/.exec(version);
  assert(match, `Unsupported release version: ${version}`);
  const [, major, minor, , alpha] = match;

  return {
    version,
    tag: alpha ? "alpha" : "latest",
    peer: alpha ? `^${version}` : `^${major}.${minor}.0`,
  };
}

// Compare the entire change with the expected result of a fixed-version bump.
// workspace:* links and CLI peers do not change any lockfile resolutions.
export function checkChanges(base: string): string {
  const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" });
  const { version, peer } = releaseInfo(readManifest("lerna.json").version);
  const files = ["lerna.json", "www/package.json", ...packages];
  const changed = git("diff", "--name-only", "-z", base, "--").split("\0").filter(Boolean);
  assert.deepEqual(changed.sort(), files.sort(), "Expected only the fixed-version manifests");
  assert.equal(git("diff", "--summary", base, "--"), "", "Unexpected file or mode change");

  for (const file of files) {
    const original = git("show", `${base}:${file}`);
    const expected: Manifest = JSON.parse(original);
    assert.notEqual(expected.version, version, `Missing version bump in ${file}`);
    expected.version = version;
    if (expected.peerDependencies?.[cli]) {
      expected.peerDependencies[cli] = peer;
    }
    const contents = JSON.stringify(expected, null, 2) + (original.endsWith("\n") ? "\n" : "");
    assert.equal(readFileSync(file, "utf8"), contents, `Unexpected release changes in ${file}`);
  }
  return version;
}
