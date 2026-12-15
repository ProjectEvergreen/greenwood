/*
 * Use Case
 * Run Greenwood with a user PostCSS config and an inline <style> tag holding only a Lit binding marker,
 * like the ones ShadyCSS leaves behind when prerendering a Lit element that binds its CSS inside a <style> tag.
 * https://github.com/ProjectEvergreen/greenwood/issues/1891
 *
 * User Result
 * Should generate a bare bones Greenwood build with the Lit binding marker <style> left as is,
 * and any other inline <style> minified.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * import { greenwoodPluginPostCss } from '@greenwood/plugin-postcss';
 *
 * {
 *   plugins: [
 *     greenwoodPluginPostCss()
 *   ]
 * }
 *
 * User Workspace
 *  src/
 *   pages/
 *     index.html
 *  postcss.config.js
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("Build Greenwood With: ", function () {
  const LABEL = "Custom PostCSS configuration and an inline <style> holding a Lit binding marker";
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

    runSmokeTest(["public", "index"], LABEL);

    describe("Inline <style> tags in the <head>", function () {
      let styles;

      before(async function () {
        const dom = await JSDOM.fromFile(
          fileURLToPath(new URL("index.html", this.context.publicDir)),
        );

        styles = dom.window.document.querySelectorAll("head style");
      });

      it("should have two inline <style> tags in the <head>", function () {
        expect(styles.length).to.equal(2);
      });

      it("should leave the Lit binding marker <style> tag as is", function () {
        expect(styles[0].getAttribute("scope")).to.equal("x-card");
        expect(styles[0].textContent.trim()).to.equal("lit$123456789");
      });

      it("should minify the other inline <style> tag", function () {
        expect(styles[1].textContent).to.equal("h1{color:blue}");
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
