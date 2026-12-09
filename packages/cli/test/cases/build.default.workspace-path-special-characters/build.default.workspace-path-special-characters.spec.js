/*
 * Use Case
 * Run Greenwood build command with no config for a project whose directory path, and whose
 * API route and SSR page filenames, contain spaces and non-ASCII characters.
 *
 * User Result
 * Should successfully generate a Greenwood build within the project's own output directory.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * None (Greenwood Default)
 *
 * User Workspace
 * my site é/
 *   src/
 *     pages/
 *       api/
 *         hello world.js
 *       café.js
 *       index.html
 *     scripts/
 *       main.js
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";

// https://github.com/ProjectEvergreen/greenwood/issues/1879
describe("Build Greenwood With: ", function () {
  const LABEL =
    "Default Greenwood Configuration and Workspace with special characters in the project path";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./my site é/", import.meta.url);
  let runner;

  before(function () {
    this.context = {
      publicDir: new URL("public/", outputUrl),
    };
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: "build" });
    });

    it("should output the index.html page", async function () {
      const html = await fs.readFile(new URL("index.html", this.context.publicDir), "utf-8");

      expect(html).to.include("<h1>Home Page</h1>");
    });

    it("should output the bundled script referenced in index.html", async function () {
      const files = await Array.fromAsync(fs.glob("main.*.js", { cwd: this.context.publicDir }));
      const html = await fs.readFile(new URL("index.html", this.context.publicDir), "utf-8");

      expect(files).to.have.lengthOf(1);
      expect(html).to.include(`/${files[0]}`);
    });

    it("should output the API route with a space in its filename", async function () {
      const contents = await fs.readFile(
        new URL("api/hello world.js", this.context.publicDir),
        "utf-8",
      );

      expect(contents).to.include("Hello World");
    });

    it("should output the SSR page with a non-ASCII character in its filename", async function () {
      const contents = await fs.readFile(new URL("café.route.js", this.context.publicDir), "utf-8");

      expect(contents).to.include("Café");
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
