/*
 * Use Case
 * Run Greenwood build command when using the puppeteer renderer plugin for prerendering
 * with Lit elements that generate ShadyCSS <style> tags in the <head>, one using static styles
 * and one binding its CSS inside a <style> tag in its template.
 * https://github.com/ProjectEvergreen/greenwood/issues/1891
 *
 * User Result
 * Should generate a Greenwood build that keeps the generated <style> tag with CSS rules
 * and removes the empty generated <style> tag along with its placeholder comment.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * {
 *   prerender: true,
 *   concurrency: 1,
 *   plugins: [
 *     ...greenwoodPluginRendererPuppeteer()
 *   ]
 * }
 *
 * User Workspace
 *  src/
 *   components/
 *     app-card.js
 *     app-container.js
 *   pages/
 *     index.html
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { JSDOM } from "jsdom";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("Build Greenwood With: ", function () {
  const LABEL = "Puppeteer prerendering of Lit elements with ShadyCSS generated styles";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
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

    runSmokeTest(["public"], LABEL);

    describe("Default output for index.html", function () {
      let dom;
      let raw;

      before(async function () {
        const outputFile = new URL("index.html", this.context.publicDir);

        raw = await fs.readFile(outputFile, "utf-8");
        dom = await JSDOM.fromFile(fileURLToPath(outputFile));
      });

      it("should keep the generated <style> tag with CSS rules and its placeholder comment", function () {
        const styles = dom.window.document.querySelectorAll('head > style[scope="app-card"]');

        expect(raw).to.contain("<!-- Shady DOM styles for app-card -->");
        expect(styles.length).to.equal(1);
        expect(styles[0].textContent).to.equal("h2.app-card{color:red}");
      });

      it("should remove the empty generated <style> tag and its placeholder comment", function () {
        const styles = dom.window.document.querySelectorAll('head > style[scope="app-container"]');

        expect(raw).to.not.contain("<!-- Shady DOM styles for app-container -->");
        expect(styles.length).to.equal(0);
      });

      it("should have prerendered content from the <app-container> and <app-card> components", function () {
        const container = dom.window.document.querySelectorAll("body app-container div.container");
        const heading = dom.window.document.querySelectorAll("body app-container app-card h2");

        expect(container.length).to.equal(1);
        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.equal("This is the card component.");
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
