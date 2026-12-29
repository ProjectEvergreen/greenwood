// Create a reviewable GitHub draft after npm publishing. Never update an existing release.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { cli, releaseInfo, type ReleaseInfo } from "./manifests.ts";

// Tags are in descending Git version order. Stable notes cover the entire alpha cycle.
export function previousTag({ version, tag }: ReleaseInfo, tags: string[]) {
  if (tag === "alpha") {
    const prefix = `v${version.split("-")[0]}-alpha.`;
    const alpha = tags.find(
      (name) => name.startsWith(prefix) && /^\d+$/.test(name.slice(prefix.length)),
    );
    if (alpha) return alpha;
  }

  const stable = tags.find((name) => /^v\d+\.\d+\.\d+$/.test(name));
  assert(stable, `No previous stable tag for v${version}`);
  return stable;
}

export function formatNotes(generated: string, tag: ReleaseInfo["tag"], diff: string) {
  // Keep all generated categories and contributor credits under Changelog.
  const changelog = generated
    .replace(/\r\n/g, "\n")
    .replace(/^## What's Changed$/m, "")
    .replace(/^\*\*Full Changelog\*\*: .+$/m, "")
    .replace(/^### /gm, "## ")
    .trim();

  const pkg = `${cli}@${tag}`;
  return `# Overview

<!-- Add release overview here -->

\`\`\`sh
# npm
$ npm i -D ${pkg}

# pnpm
$ pnpm i -D ${pkg}

# Deno
$ deno i -D ${pkg}

# Yarn 1.x (classic)
$ yarn upgrade ${pkg} --dev
\`\`\`

# Changelog

${changelog || "N / A"}

# Features (Early Access)

N / A

# Breaking Changes

N / A

# Known Issues

N / A

# Diff

${diff}
`;
}

if (import.meta.main) {
  const {
    GITHUB_REPOSITORY: repo,
    GITHUB_SHA: sha,
    GITHUB_STEP_SUMMARY: summary,
    VERSION,
  } = process.env;
  assert(repo && sha && summary && VERSION, "Missing release workflow metadata");
  const info = releaseInfo(VERSION);
  const tag = `v${info.version}`;
  const alpha = info.tag === "alpha";
  const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
  assert.equal(git("rev-list", "-n", "1", `refs/tags/${tag}`), sha, `Unexpected commit for ${tag}`);
  const tags = git("tag", "--merged", `${sha}^`, "--sort=-version:refname", "--list", "v*");
  const previous = previousTag(info, tags.split("\n"));
  const diff = `https://github.com/${repo}/compare/${previous}...${tag}`;

  // The releases list includes drafts for callers with write access. A failed lookup must stop the job.
  const releases = `repos/${repo}/releases`;
  const gh = (args: string[], input?: string) =>
    execFileSync("gh", args, { encoding: "utf8", input }).trim();
  const existing = gh([
    "api",
    `${releases}?per_page=100`,
    "--paginate",
    "--jq",
    `.[] | select(.tag_name == "${tag}") | {draft, html_url}`,
  ]);

  let url: string;
  let draft: boolean;
  if (existing) {
    ({ html_url: url, draft } = JSON.parse(existing));
  } else {
    const generated = gh([
      "api",
      `${releases}/generate-notes`,
      "-f",
      `tag_name=${tag}`,
      "-f",
      `previous_tag_name=${previous}`,
      "--jq",
      ".body",
    ]);
    url = gh(
      [
        "release",
        "create",
        tag,
        "--repo",
        repo,
        "--verify-tag",
        "--draft",
        `--prerelease=${alpha}`,
        "--title",
        tag,
        "--notes-file",
        "-",
      ],
      formatNotes(generated, info.tag, diff),
    );
    draft = true;
  }

  const link = draft ? "Review and edit draft release notes" : "View published release";
  appendFileSync(
    summary,
    `### Greenwood ${tag}

- npm dist-tag: \`${info.tag}\`
- Release type: ${alpha ? "Pre-release" : "Stable"}
- Release notes: ${draft ? "Draft" : "Published"}

[${link}](${url}) · [Compare changes since ${previous}](${diff})
`,
  );
  console.log(`${link}: ${url}`);
}
