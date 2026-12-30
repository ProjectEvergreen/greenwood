/*
 * Use Case
 * Run Greenwood build command with both base path and active content configuration set (no prerendering).
 *
 * User Result
 * Should generate a Greenwood build where the bundled data client fetches graph.json prefixed
 * with the configured base path, instead of from the root of the domain.
 * A linked stylesheet imported from JavaScript should use the same base path in both files.
 * https://github.com/ProjectEvergreen/greenwood/issues/1738
 *
 * User Command
 * greenwood build
 *
 * User Config
 * {
 *   activeContent: true,
 *   basePath: '/my-path'
 * }
 *
 * User Workspace
 * src/
 *   global.css
 *   components/
 *     header.js
 *   pages/
 *     index.html
 */
import { expect } from "chai";
import fs from "node:fs";
import { glob } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("Build Greenwood With: ", function () {
  const LABEL = "Base Path Configuration with Active Content";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const basePath = "/my-path";
  let runner;

  before(function () {
    this.context = {
      publicDir: new URL("public/", outputUrl),
    };
    runner = new Runner();
  });

  describe(LABEL, function () {
    let dom;

    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: "build" });
      dom = await JSDOM.fromFile(fileURLToPath(new URL("index.html", this.context.publicDir)));
    });

    runSmokeTest(["public", "index"], LABEL);

    describe("Graph data emitted to the output directory", function () {
      it("should emit graph.json at the root of the output directory", function () {
        expect(fs.existsSync(new URL("graph.json", this.context.publicDir))).to.equal(true);
      });
    });

    describe("Index page <script> tag setup for base path and active content", function () {
      it("should have a <script> tag for tracking base path configuration", function () {
        const basePathScript = Array.from(
          dom.window.document.querySelectorAll("head > script"),
        ).filter((tag) => tag.getAttribute("data-gwd") === "base-path");

        expect(basePathScript.length).to.equal(1);
        expect(basePathScript[0].textContent).to.contain(
          `globalThis.__GWD_BASE_PATH__="${basePath}"`,
        );
      });

      it("should have a <script> tag that confirms content as data is set", function () {
        const stateScripts = dom.window.document.querySelectorAll("script#content-as-data-state");

        expect(stateScripts.length).to.equal(1);
        expect(stateScripts[0].textContent).to.contain(
          "globalThis.__CONTENT_AS_DATA_STATE__ = true;",
        );
      });
    });

    describe("Bundled header module", function () {
      let bundledClientContents;

      before(async function () {
        const bundledJs = await Array.fromAsync(
          glob("header.*.js", { cwd: this.context.publicDir }),
        );

        bundledClientContents = fs.readFileSync(
          new URL(bundledJs[0], this.context.publicDir),
          "utf-8",
        );
      });

      // https://github.com/ProjectEvergreen/greenwood/issues/1914
      it("should import the linked stylesheet using the same base path", function () {
        const href = dom.window.document
          .querySelector('link[rel="stylesheet"]')
          .getAttribute("href");

        expect(href).to.match(/^\/my-path\/global\.[\w-]+\.css$/);
        expect(bundledClientContents).to.contain(`from"${href}"with{type:"css"}`);
      });

      it("should resolve the base path from the injected global at runtime", function () {
        expect(bundledClientContents).to.contain("__GWD_BASE_PATH__");
      });

      // https://github.com/ProjectEvergreen/greenwood/issues/1738
      it("should fetch graph.json prefixed with the base path", function () {
        expect(bundledClientContents).to.match(/fetch\(`\$\{[a-zA-Z_$][\w$]*\}\/graph\.json`\)/);
      });

      it("should not fetch graph.json from the root of the domain", function () {
        expect(bundledClientContents).to.not.contain('fetch("/graph.json")');
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
