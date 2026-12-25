/*
 * Use Case
 * Exercise advanced CSS bundling and optimization with conditional imports,
 * styles added by a resource plugin, and relative URLs in custom properties.
 *
 * User Result
 * The emitted stylesheets should preserve the original and plugin-provided rules,
 * media conditions, and cascade layers. Asset URLs should include the base path
 * and content hash while preserving query strings and fragments.
 * The build should report invalid import ordering.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * A base path of /docs and a resource plugin that prepends a theme import to main.css.
 */
import { rejects } from "node:assert/strict";
import fs from "node:fs/promises";
import { expect } from "chai";
import { Runner } from "gallinago";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";

describe("Build Greenwood with advanced CSS bundling and optimization", function () {
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const publicDir = new URL("public/", outputUrl);
  const runner = new Runner();

  async function readStylesheet(name) {
    const files = await Array.fromAsync(
      fs.glob(`${name}.*.css`, { cwd: new URL("styles/", publicDir) }),
    );
    expect(files).to.have.lengthOf(1);

    return fs.readFile(new URL(`styles/${files[0]}`, publicDir), "utf-8");
  }

  describe("Bundled stylesheets", function () {
    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: "build" });
    });

    after(async function () {
      await runner.teardown(getOutputTeardownFiles(outputUrl));
    });

    it("should bundle the theme added by preIntercept alongside the original styles", async function () {
      const css = await readStylesheet("main");

      expect(css).to.include("h1{color:green}");
      expect(css).to.include("body{color:red}");
      expect(css).not.to.include("@import");
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1923
    it("should preserve import conditions and the rules that follow them", async function () {
      const css = await readStylesheet("conditions");

      expect(css).to.include('@import "//example.com/theme.css" screen;');
      expect(css).to.include("@media print{@layer theme{h1{color:#000}");
      expect(css).to.include("h1{color:red}");
    });

    it("should resolve each icon relative to its own stylesheet and preserve fragments", async function () {
      const css = await readStylesheet("conditions");

      // Both stylesheets reference ./icon.svg but live in different directories.
      for (const [directory, queryAndFragment] of [
        ["print", "?v=2#custom"],
        ["styles", ""],
      ]) {
        const icons = await Array.fromAsync(
          fs.glob("icon.*.svg", { cwd: new URL(`${directory}/`, publicDir) }),
        );

        expect(icons).to.have.lengthOf(1);
        expect(css).to.include(`--icon:url(/docs/${directory}/${icons[0]}${queryAndFragment})`);
      }
      expect(css).to.include("mask:url(#clip)");
    });
  });

  describe("Invalid CSS import order", function () {
    async function buildWithPage(page) {
      await runner.setup(outputUrl, {
        setupFiles: [
          {
            source: new URL(`fixtures/${page}`, outputUrl),
            destination: new URL(`src/pages/${page}`, outputUrl),
          },
        ],
      });
      await runner.runCommand(cliUrl, { args: "build" });
    }

    afterEach(async function () {
      await runner.teardown(getOutputTeardownFiles(outputUrl));
    });

    it("should report a local import after other rules", async function () {
      await rejects(buildWithPage("late.html"), /Move imports before other rules/);
    });

    it("should report a remote import after a bundled import", async function () {
      await rejects(buildWithPage("remote-last.html"), /external .*@import.* after a bundled/i);
    });
  });
});
