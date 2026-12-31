// Before Lerna publishes, check npm for missing packages and prevent dist-tag rollbacks.
// Afterward, verify that each published version and dist-tag matches the release.
import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";
import semver from "semver";
import { packages, readManifest, releaseInfo, type ReleaseInfo } from "./manifests.ts";

const requestTimeout = 15_000;
const pollInterval = 30_000;
const verificationMinutes = 20;

type PackageRelease = ReleaseInfo & { name: string };
type VerificationIssue = { kind: "unavailable" | "tag"; reason: string };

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

async function verify(
  pkg: PackageRelease,
  published: boolean,
  timeout = requestTimeout,
): Promise<VerificationIssue | undefined> {
  const { name, version, tag } = pkg;
  const url = "https://registry.npmjs.org/" + name.replace("/", "%2F");
  const signal = AbortSignal.timeout(timeout);
  let metadata: RegistryMetadata;
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/vnd.npm.install-v1+json" },
      signal,
    });
    const { status } = response;
    if (!published && status === 404) {
      throw new Error(
        `npm could not find ${name} (404). For new packages, see ` +
          "https://github.com/ProjectEvergreen/greenwood/blob/master/CONTRIBUTING.md#adding-a-new-package",
      );
    }
    if (published && ([404, 408, 429].includes(status) || status >= 500)) {
      return { kind: "unavailable", reason: `${name}: registry returned ${status}` };
    }
    assert(response.ok, `${name}: registry returned ${status}`);
    metadata = await response.json();
  } catch (error) {
    const networkError =
      error instanceof TypeError && ["fetch failed", "terminated"].includes(error.message);
    if (published && (signal.aborted || networkError)) {
      const reason = signal.aborted ? "request timed out" : "connection failed";
      return { kind: "unavailable", reason: `${name}: registry ${reason}` };
    }
    throw error;
  }

  if (!published) {
    checkTags(name, metadata["dist-tags"], pkg, false);
    return;
  }

  // npm may still serve the previous dist-tags while the new version is being scanned
  const release = metadata.versions[version];
  if (!release) return { kind: "unavailable", reason: `${name}@${version} is not visible yet` };
  assert.equal(release.version, version, `Invalid registry metadata for ${name}@${version}`);
  try {
    checkTags(name, metadata["dist-tags"], pkg, true);
  } catch (error) {
    if (!(error instanceof assert.AssertionError)) throw error;
    return { kind: "tag", reason: error.message.split("\n")[0] };
  }
  console.log(`Verified ${name}@${version} (${tag})`);
}

function reportTimeout(total: number, issues: VerificationIssue[]) {
  const commit = process.env.GITHUB_SHA ?? "the release commit";
  const message = [
    `npm verification timed out after ${verificationMinutes} minutes. Verified ${total - issues.length}/${total} packages.`,
    ...issues.map(({ reason }) => `- ${reason}`),
    `To retry locally from ${commit}, run node scripts/release/registry.ts after`,
  ].join("\n");
  if (issues.some(({ kind }) => kind === "tag")) throw new Error(message);

  if (process.env.GITHUB_ACTIONS === "true") {
    // escape workflow command data so the whole message appears in one annotation
    const data = message.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
    console.warn(`::warning::${data}`);
  } else {
    console.warn(message);
  }
}

async function verifyPublished(releases: PackageRelease[]) {
  // npm scans packages before making them available, so each version can appear at a different time
  const deadline = Date.now() + verificationMinutes * 60_000;
  const pending = new Map<PackageRelease, VerificationIssue>(
    releases.map((pkg) => [pkg, { kind: "unavailable", reason: pkg.name }]),
  );

  while (pending.size) {
    const start = Date.now();
    if (start >= deadline) {
      return reportTimeout(releases.length, [...pending.values()]);
    }

    const timeout = Math.min(requestTimeout, deadline - start);
    await Promise.all(
      [...pending].map(async ([pkg, previous]) => {
        const issue = await verify(pkg, true, timeout);
        if (!issue) {
          pending.delete(pkg);
        } else if (previous.kind !== "tag" || issue.kind === "tag") {
          // a later network failure must not hide a known dist-tag mismatch
          pending.set(pkg, issue);
        }
      }),
    );

    const progress = `Verified ${releases.length - pending.size}/${releases.length} packages`;
    if (!pending.size) {
      console.log(progress);
      return;
    }
    console.log(`${progress}, waiting for ${pending.size}`);
    const nextCheck = Math.min(start + pollInterval, deadline);
    await setTimeout(Math.max(0, nextCheck - Date.now()));
  }
}

if (import.meta.main) {
  const mode = process.argv[2];
  assert(["before", "after"].includes(mode));

  const releases = packages.map((file) => {
    const { name, version } = readManifest(file);
    assert(name, `Missing package name in ${file}`);
    return { name, ...releaseInfo(version) };
  });

  if (mode === "before") {
    await Promise.all(releases.map((pkg) => verify(pkg, false)));
  } else {
    await verifyPublished(releases);
  }
}
