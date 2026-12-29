/*
 * Use Case
 * Run Greenwood build with CSS Modules plugin.
 *
 * User Result
 * Should generate a Greenwood project with CSS Modules properly transformed.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * import { greenwoodPluginCssModules } import '@greenwood/plugin-css-modules';
 *
 * {
 *   plugins: [
 *     greenwoodPluginCssModules()
 *   ]
 * }
 *
 * User Workspace
 * src/
 *   components/
 *     header/
 *       header.js
 *       header.module.css
 *     logo/
 *       logo.js
 *       logo.module.css
 *   index.html
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import fs from "node:fs";
import glob from "glob-promise";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { getOutputTeardownFiles, HASH_REGEX } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";
import { implementation } from "jsdom/lib/jsdom/living/nodes/HTMLStyleElement-impl.js";

describe("Build Greenwood With: ", function () {
  const LABEL = "Default Configuration for CSS Modules";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let runner;
  let updateAStyleBlockRef;

  before(function () {
    this.context = {
      publicDir: new URL("public/", outputUrl),
    };
    runner = new Runner({ forwardParentArgs: true });
  });

  describe(LABEL, function () {
    before(async function () {
      // JSDOM doesn't support CSS nesting and kind of blows up in the console as it tries to parse it automatically
      // https://github.com/jsdom/jsdom/issues/2005#issuecomment-2397495853
      updateAStyleBlockRef = implementation.prototype._updateAStyleBlock;
      implementation.prototype._updateAStyleBlock = () => {};

      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: "build" });
    });

    runSmokeTest(["public"], LABEL);

    describe("index.html with expected CSS and SSR contents", function () {
      const HEADER_CLASSES = ["container", "navBarMenu", "navBarMenuItem"];
      let dom;
      let headerHash;
      let expectedHeaderCss;

      before(async function () {
        dom = await JSDOM.fromFile(fileURLToPath(new URL("index.html", this.context.publicDir)));
        const styleText = dom.window.document.querySelector("head style").textContent;
        headerHash = styleText.match(
          new RegExp(String.raw`\.header-(${HASH_REGEX})-container\{`),
        )?.[1];
        expectedHeaderCss = await fs.promises.readFile(
          new URL("./expected.header.css", import.meta.url),
          "utf-8",
        );
      });

      describe("Header component with CSS Modules", () => {
        it("should have the expected scoped CSS inlined in a <style> tag", () => {
          const styles = dom.window.document.querySelectorAll("head style");
          const styleText = styles[0].textContent;
          expect(styles.length).to.equal(1);
          expect(headerHash).to.be.a("string");
          const expected = expectedHeaderCss.trim().replaceAll("[placeholder]", headerHash);
          expect(styleText).to.contain(expected);
        });

        it("should have the source <app-header> CSS class names as scoped class names inlined in a <style> tag", () => {
          const styles = dom.window.document.querySelectorAll("head style");
          const styleText = styles[0].textContent;
          for (const name of HEADER_CLASSES) {
            expect(styleText).to.contain(`.header-${headerHash}-${name}`);
          }
          expect(styleText).not.to.contain("undefined");
        });

        // https://github.com/ProjectEvergreen/greenwood/issues/1792
        it("should scope every class in compound and complex selector lists from a second CSS Modules import", function () {
          const styleText = dom.window.document.querySelector("head style").textContent;

          ["accent", "emphasis", "nestedAccent", "attributeAccent"].forEach((name) => {
            expect(styleText).to.match(new RegExp(`theme-${HASH_REGEX}-${name}`));
          });
        });

        it("should scope classes inside functional selectors and preserve IDs and keyframes", () => {
          const styleText = dom.window.document.querySelector("head style").textContent;

          expect(styleText).to.match(
            new RegExp(
              String.raw`#banner:is\(\.theme-(${HASH_REGEX})-featured,\.theme-\1-accent\):has\(>\.theme-\1-badge\)`,
            ),
          );
          expect(styleText).to.include("animation:1s reveal");
          expect(styleText).to.include("@keyframes reveal");
        });

        describe("JavaScript bundling referencing a CSS Module", function () {
          let bundles;
          let modules;
          let contents;

          before(async function () {
            bundles = glob.sync(fileURLToPath(new URL("header*.*.js", this.context.publicDir)));
            modules = glob.sync(fileURLToPath(new URL("header*.css", this.context.publicDir)));
            contents = fs.readFileSync(bundles[0], "utf-8");
          });

          it("should only emit one <app-header> bundle", () => {
            expect(bundles.length).to.equal(1);
          });

          it("should NOT emit a module.css file", () => {
            expect(modules.length).to.equal(0);
          });

          it("should not have any references to CSS modules in the JavaScript bundle", function () {
            expect(contents).to.not.contain('from"/header.module');
          });

          it("should have transformed class names in the JavaScript bundle", function () {
            for (const name of HEADER_CLASSES) {
              expect(contents).to.contain(`class="header-${headerHash}-${name}"`);
            }
          });

          it("should not have any references to 'undefined' in the JavaScript bundle", function () {
            expect(contents).to.not.contain("undefined");
          });

          // https://github.com/ProjectEvergreen/greenwood/issues/1792
          it("should transform multiple CSS Module imports from one script", function () {
            expect(contents).to.match(new RegExp(`class="theme-${HASH_REGEX}-accent"`));
            expect(contents).to.not.contain("styles.container");
            expect(contents).to.not.contain("theme.accent");
            expect(contents).to.not.match(/theme\[["']accent["']\]/);
          });
        });
      });

      describe("Logo component nested in <app-header> component", () => {
        it("should have the expected logo CSS inlined into the style tag", () => {
          const styles = dom.window.document.querySelectorAll("head style");
          const styleText = styles[0].textContent.replace(/\s+/g, "").replace(/;/g, "");
          const expectedStyles = new RegExp(
            `.logo-${HASH_REGEX}-container{display:flex}.logo-${HASH_REGEX}-logo{width:100%display:inline-block`,
          );
          expect(styleText).to.match(expectedStyles);
        });
      });
    });
  });

  after(async function () {
    implementation.prototype._updateAStyleBlock = updateAStyleBlockRef;

    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
