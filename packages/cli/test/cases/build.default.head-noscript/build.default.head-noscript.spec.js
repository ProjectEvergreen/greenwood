/*
 * Use Case
 * Run Greenwood build command with <noscript> elements in the <head> of a page and the app layout.
 *
 * User Result
 * Should keep the <noscript> elements in the merged <head>, with their children still inside them,
 * bundle any stylesheets inside them, and not preload those stylesheets.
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
import fs from "node:fs";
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
    let noscripts;
    let dom;

    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: "build" });

      dom = await JSDOM.fromFile(fileURLToPath(new URL("index.html", this.context.publicDir)));
      headStyles = [...dom.window.document.querySelectorAll("head > style")].map(
        (style) => style.textContent,
      );
      noscripts = [...dom.window.document.querySelectorAll("head > noscript")];
    });

    it("should still have the page stylesheet in the <head>", function () {
      const links = dom.window.document.querySelectorAll(
        'head > link[rel="stylesheet"][href*="main"]',
      );

      expect(links.length).to.equal(1);
    });

    it("should have all the <noscript> elements from the page and the app layout in the <head>", function () {
      expect(noscripts.length).to.equal(4);
    });

    it("should not have a <noscript> <meta> refresh in the <head>", function () {
      const metas = dom.window.document.querySelectorAll('head > meta[http-equiv="refresh"]');

      expect(metas.length).to.equal(0);
    });

    it("should have the <meta> refresh inside a <noscript>", function () {
      const metas = dom.window.document.querySelectorAll(
        'head > noscript > meta[http-equiv="refresh"]',
      );

      expect(metas.length).to.equal(1);
      expect(metas[0].getAttribute("content")).to.equal("0; url=/no-js/");
    });

    it("should not have a <noscript> <link> in the <head>", function () {
      const links = dom.window.document.querySelectorAll('head > link[href*="fonts"]');

      expect(links.length).to.equal(0);
    });

    it("should have a bundled stylesheet <link> inside a <noscript>", function () {
      const links = dom.window.document.querySelectorAll(
        'head > noscript > link[rel="stylesheet"]',
      );
      const href = links[0].getAttribute("href");

      expect(links.length).to.equal(1);
      expect(href).to.match(/^\/styles\/fonts\.[\w-]+\.css$/);
      expect(fs.existsSync(new URL(`.${href}`, this.context.publicDir))).to.equal(true);
    });

    it("should not have a preload <link> for the <noscript> stylesheet", function () {
      const preloads = [...dom.window.document.querySelectorAll('link[rel="preload"]')];

      expect(preloads.some((link) => link.getAttribute("href").includes("fonts"))).to.equal(false);
      expect(preloads.some((link) => link.getAttribute("href").includes("main"))).to.equal(true);
    });

    it("should not have a page <noscript> <style> in the <head>", function () {
      expect(headStyles.some((style) => style.includes("needs-js"))).to.equal(false);
    });

    it("should not have an app layout <noscript> <style> in the <head>", function () {
      expect(headStyles.some((style) => style.includes("js-menu"))).to.equal(false);
    });

    it("should have the page and app layout <style> tags inside a <noscript>", function () {
      const styles = [...dom.window.document.querySelectorAll("head > noscript > style")].map(
        (style) => style.textContent,
      );

      expect(styles.length).to.equal(2);
      expect(styles.some((style) => style.includes("needs-js"))).to.equal(true);
      expect(styles.some((style) => style.includes("js-menu"))).to.equal(true);
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
