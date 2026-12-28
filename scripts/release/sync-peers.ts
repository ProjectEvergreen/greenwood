import { writeFileSync } from "node:fs";
import { cli, packages, readManifest, releaseInfo } from "./manifests.ts";

// Lerna runs the root version hook after writing the new workspace versions.
const { peer } = releaseInfo(readManifest("lerna.json").version);

for (const file of packages) {
  const pkg = readManifest(file);

  if (pkg.peerDependencies?.[cli] && pkg.peerDependencies[cli] !== peer) {
    pkg.peerDependencies[cli] = peer;
    writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
  }
}
