/*
 * Use Case
 * Scaffold from minimal template and install dependencies with pnpm.
 *
 * User Result
 * Should generate a lockfile and build the scaffolded project with the local CLI.
 *
 * User Command
 * npx @greenwood/init --name=my-app --install pnpm
 *
 * User Workspace
 * N / A
 */
import { expect } from "chai";
import fs from "node:fs";
import { Runner } from "gallinago";
import { runSmokeTest } from "../../../../../test/smoke-test.js";

describe("Initialize a new Greenwood project: ", function () {
  const LABEL = "Scaffolding a new project with dependencies installed through PNPM";
  const APP_NAME = "my-app";
  const initUrl = new URL("../../../src/index.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const initOutputUrl = new URL(`${APP_NAME}/`, outputUrl);
  let initRunner;
  let greenwoodRunner;

  before(function () {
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
        args: ["--name", APP_NAME, "--install", "pnpm", "--ts", "no"],
      });
    });

    describe("should install with pnpm", function () {
      const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);

      before(async function () {
        await greenwoodRunner.setup(initOutputUrl);
        await greenwoodRunner.runCommand(cliUrl, { args: "build" });
      });

      runSmokeTest(["public", "index"], LABEL);

      it("should generate a pnpm-lock.yaml file", function () {
        expect(fs.existsSync(new URL("pnpm-lock.yaml", initOutputUrl))).to.be.true;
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
    await initRunner.teardown([initOutputUrl]);
  });
});
