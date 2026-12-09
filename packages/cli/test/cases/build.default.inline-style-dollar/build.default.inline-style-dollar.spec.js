/*
 * Use Case
 * Run Greenwood build command with no config and an inline <style> tag whose CSS contains a "$",
 * e.g. an attribute selector like a[href$=".pdf"], along with an @import and a url() asset reference.
 * https://github.com/ProjectEvergreen/greenwood/issues/1891
 *
 * User Result
 * Should generate a bare bones Greenwood build with the inline <style> optimized like any other,
 * with the @import inlined and the url() asset bundled into the output directory.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * None (Greenwood Default)
 *
 * User Workspace
 *  src/
 *   images/
 *     pdf.svg
 *   pages/
 *     index.html
 *   styles/
 *     main.css
 */
import fs from "node:fs/promises";
import { JSDOM } from "jsdom";
import { expect } from "chai";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("Build Greenwood With: ", function () {
  const LABEL = "Default Greenwood Configuration and an inline <style> containing a dollar sign";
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
    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: "build" });
    });

    runSmokeTest(["public", "index"], LABEL);

    describe("Inline <style> tag with an attribute selector using $=", function () {
      let styles;
      let images;

      before(async function () {
        const dom = await JSDOM.fromFile(
          fileURLToPath(new URL("index.html", this.context.publicDir)),
        );

        styles = dom.window.document.querySelectorAll("head style");
        images = await Array.fromAsync(
          fs.glob("pdf.*.svg", { cwd: new URL("images/", this.context.publicDir) }),
        );
      });

      it("should have one inline <style> tag in the <head>", function () {
        expect(styles.length).to.equal(1);
      });

      it("should inline the contents of the @import", function () {
        const contents = styles[0].textContent;

        expect(contents).to.not.contain("@import");
        expect(contents).to.contain("h1{color:red}");
      });

      it("should keep the $= attribute selector and minify the inline <style> contents", function () {
        expect(styles[0].textContent).to.contain("a[href$='.pdf']{background-image:url(");
      });

      it("should output the url() asset with a hash and reference it from the inline <style>", function () {
        expect(images.length).to.equal(1);
        expect(styles[0].textContent).to.contain(`/images/${images[0]}`);
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
