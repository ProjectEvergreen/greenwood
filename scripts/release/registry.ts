// Before Lerna publishes, check npm for missing packages and prevent dist-tag rollbacks.
// Afterward, verify that each published version and dist-tag matches the release.
import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";
import semver from "semver";
import { packages, readManifest, releaseInfo, type ReleaseInfo } from "./manifests.ts";

type RegistryMetadata = {
  "dist-tags": Partial<Record<ReleaseInfo["tag"], string>>;
  versions: Record<string, { version: string }>;
};

export function checkTags(
  name: string,
  tags: RegistryMetadata["dist-tags"],
  { version, tag }: ReleaseInfo,
  published: boolean,
) {
  if (published) {
    assert.equal(tags[tag], version, `${name}@${tag} points to ${tags[tag]}, expected ${version}`);
  } else if (tags[tag]) {
    assert(
      !semver.gt(tags[tag], version),
      `Refusing to move ${name}@${tag} back from ${tags[tag]}`,
    );
  }
  if (tag === "alpha" && tags.latest) {
    assert(semver.gt(version, tags.latest), `${name}@latest is already ${tags.latest}`);
  }
}

async function verify(file: string, published: boolean) {
  const { name, version } = readManifest(file);
  assert(name, `Missing package name in ${file}`);
  const info = releaseInfo(version);
  const url = "https://registry.npmjs.org/" + name.replace("/", "%2F");

  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { Accept: "application/vnd.npm.install-v1+json" },
        signal: AbortSignal.timeout(15000),
      });
      if (!published && response.status === 404) {
        throw new Error(
          `npm could not find ${name} (404). For new packages, see ` +
            "https://github.com/ProjectEvergreen/greenwood/blob/master/CONTRIBUTING.md#adding-a-new-package",
        );
      }
      assert(response.ok, `${name}: registry returned ${response.status}`);
      const metadata: RegistryMetadata = await response.json();
      checkTags(name, metadata["dist-tags"], info, published);
      if (published) {
        const release = metadata.versions[version];
        assert.equal(release?.version, version, `Missing ${name}@${version}`);
        console.log(`Verified ${name}@${version} (${info.tag})`);
      }
      return;
    } catch (error) {
      if (!published || attempt === 6) throw error;
      console.warn(error instanceof Error ? error.message : error);
      await setTimeout(10000);
    }
  }
}

if (import.meta.main) {
  const mode = process.argv[2];
  assert(["before", "after"].includes(mode));

  await Promise.all(packages.map((file) => verify(file, mode === "after")));
}
