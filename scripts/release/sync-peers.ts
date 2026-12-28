// After Lerna bumps the workspace versions, the root version hook runs this script
// to update each plugin's CLI peer range for the new alpha or stable release.
import { writeFileSync } from "node:fs";
import { cli, packages, readManifest, releaseInfo } from "./manifests.ts";

const { peer } = releaseInfo(readManifest("lerna.json").version);

for (const file of packages) {
  const pkg = readManifest(file);

  if (pkg.peerDependencies?.[cli] && pkg.peerDependencies[cli] !== peer) {
    pkg.peerDependencies[cli] = peer;
    writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
  }
}
