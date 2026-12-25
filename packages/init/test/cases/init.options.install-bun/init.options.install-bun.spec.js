import { expect } from "chai";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { Runner } from "gallinago";
import { runSmokeTest } from "../../../../../test/smoke-test.js";

describe("Initialize a new Greenwood project with Bun", function () {
  const outputUrl = new URL("./", import.meta.url);
  const appUrl = new URL("./my-app/", outputUrl);
  const runner = new Runner();

  before(async function () {
    this.context = { publicDir: new URL("public/", appUrl) };
    await runner.setup(outputUrl, { create: false });
    await runner.runCommand(new URL("../../../src/index.js", import.meta.url), {
      args: ["--name", "my-app", "--install", "bun", "--ts", "yes"],
    });
  });

  it("installs dependencies with Bun", function () {
    expect(fs.existsSync(new URL("bun.lock", appUrl))).to.be.true;
    expect(fs.existsSync(new URL(".npmrc", appUrl))).to.be.false;
    expect(fs.existsSync(new URL("node_modules/@greenwood/cli/package.json", appUrl))).to.be.true;
  });

  it("runs Greenwood with Bun and preserves the TypeScript check", function () {
    const { scripts } = JSON.parse(fs.readFileSync(new URL("package.json", appUrl), "utf8"));

    expect(scripts).to.deep.equal({
      dev: "bun --bun greenwood develop",
      start: "bun --bun greenwood develop",
      build: "bun --bun greenwood build",
      serve: "bun --bun greenwood serve",
      check: "tsc",
    });

    const result = spawnSync("bun", ["run", "check"], { cwd: appUrl, encoding: "utf8" });
    expect(result.error).to.be.undefined;
    expect(result.status, result.stdout + result.stderr).to.equal(0);
  });

  describe("Building the scaffold with the workspace CLI", function () {
    before(async function () {
      const cli = new Runner();
      await cli.setup(appUrl);
      await cli.runCommand(new URL("../../../../cli/src/bin.js", import.meta.url), {
        args: "build",
      });
    });

    runSmokeTest(["public", "index"], "Bun");
  });

  after(async function () {
    await runner.teardown([appUrl]);
  });
});
