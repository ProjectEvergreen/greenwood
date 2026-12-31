/*
 * Use Case
 * Scaffold from minimal template and install dependencies with Yarn.
 *
 * User Result
 * Should generate a lockfile and build the scaffolded project with the local CLI.
 *
 * User Command
 * npx @greenwood/init --name=my-app --install yarn
 *
 * User Workspace
 * N / A
 */
import { expect } from "chai";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Runner } from "gallinago";
import { runSmokeTest } from "../../../../../test/smoke-test.js";

describe("Initialize a new Greenwood project: ", function () {
  const LABEL = "Scaffolding a new project with dependencies installed through Yarn";
  const APP_NAME = "my-app";
  const initUrl = new URL("../../../src/index.js", import.meta.url);
  let outputUrl;
  let initOutputUrl;
  let initRunner;
  let greenwoodRunner;

  before(function () {
    // Scaffold outside the repo so Yarn Classic can install the app's dependencies.
    // Inside the repo, Yarn reads the root package.json's pnpm pin and refuses to install.
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "greenwood-yarn-"));

    outputUrl = pathToFileURL(tempDir + path.sep);
    initOutputUrl = new URL(`${APP_NAME}/`, outputUrl);

    this.context = {
      publicDir: new URL("public/", initOutputUrl),
    };

    initRunner = new Runner();
    greenwoodRunner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      await initRunner.setup(outputUrl, { create: false });
      await initRunner.runCommand(initUrl, {
        args: ["--name", APP_NAME, "--install", "yarn", "--ts", "no"],
      });
    });

    describe("should install with Yarn", function () {
      const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);

      before(async function () {
        await greenwoodRunner.setup(initOutputUrl);
        await greenwoodRunner.runCommand(cliUrl, { args: "build" });
      });

      runSmokeTest(["public", "index"], LABEL);

      it("should generate a yarn.lock file", function () {
        expect(fs.existsSync(new URL("yarn.lock", initOutputUrl))).to.be.true;
      });

      it("should install the CLI in the scaffolded project", function () {
        const cliManifest = new URL("node_modules/@greenwood/cli/package.json", initOutputUrl);

        expect(fs.existsSync(cliManifest)).to.be.true;
      });

      it("should not generate a .npmrc file", function () {
        expect(fs.existsSync(new URL(".npmrc", initOutputUrl))).to.be.false;
      });
    });
  });

  after(async function () {
    await initRunner.teardown([outputUrl]);
  });
});
