/*
 * Use Case
 * Run Greenwood build command with <noscript> elements in the <head> of a page and the app layout.
 *
 * User Result
 * Should not move the children of a <noscript> into the <head>, so they do not apply when JavaScript is enabled.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * None
 *
 * User Workspace
 * src/
 *   layouts/
 *     app.html
 *   pages/
 *     index.html
 *   styles/
 *     fonts.css
 *     main.css
 */
import { JSDOM } from "jsdom";
import { expect } from "chai";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

// https://github.com/ProjectEvergreen/greenwood/issues/1881
describe("Build Greenwood With: ", function () {
  const LABEL = "Default Greenwood Configuration and Workspace with <noscript> in the <head>";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let runner;

  before(function () {
    this.context = {
      publicDir: new URL("public/", outputUrl),
    };
    runner = new Runner();
  });

  describe(LABEL, function () {
    let headStyles;
    let dom;

    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: "build" });

      dom = await JSDOM.fromFile(fileURLToPath(new URL("index.html", this.context.publicDir)));
      headStyles = [...dom.window.document.querySelectorAll("head > style")].map(
        (style) => style.textContent,
      );
    });

    it("should still have the page stylesheet in the <head>", function () {
      const links = dom.window.document.querySelectorAll(
        'head > link[rel="stylesheet"][href*="main"]',
      );

      expect(links.length).to.equal(1);
    });

    it("should not have a <noscript> <meta> refresh in the <head>", function () {
      const metas = dom.window.document.querySelectorAll('head > meta[http-equiv="refresh"]');

      expect(metas.length).to.equal(0);
    });

    it("should not have a <noscript> <link> in the <head>", function () {
      const links = dom.window.document.querySelectorAll('head > link[href*="fonts"]');

      expect(links.length).to.equal(0);
    });

    it("should not have a page <noscript> <style> in the <head>", function () {
      expect(headStyles.some((style) => style.includes("needs-js"))).to.equal(false);
    });

    it("should not have an app layout <noscript> <style> in the <head>", function () {
      expect(headStyles.some((style) => style.includes("js-menu"))).to.equal(false);
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
