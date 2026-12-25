/*
 * Use Case
 * Run Greenwood build with CSS Modules plugin and pre-rendering, including an example using TypeScript.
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
 *   prerender: true,
 *   plugins: [
 *     greenwoodPluginCssModules()
 *   ]
 * }
 *
 * User Workspace
 * src/
 *   pages/
 *     about.html
 *     index.html
 *   components/
 *     footer/
 *       footer.js
 *       footer.module.css
 *     header/
 *       header.js
 *       header.module.css
 *     logo/
 *       logo.ts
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
  const LABEL = "Default Configuration for CSS Modules with pre-rendering";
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
      const FOOTER_CLASSES = ["footer", "logo", "socialTray", "socialIcon"];
      let dom;
      let headerHash;
      let footerHash;
      let expectedHeaderCss;
      let expectedFooterCss;

      before(async function () {
        dom = await JSDOM.fromFile(fileURLToPath(new URL("index.html", this.context.publicDir)));
        const styleText = dom.window.document.querySelector("head style").textContent;
        headerHash = styleText.match(
          new RegExp(String.raw`\.header-(${HASH_REGEX})-container\{`),
        )?.[1];
        footerHash = styleText.match(
          new RegExp(String.raw`\.footer-(${HASH_REGEX})-footer\{`),
        )?.[1];
        expectedHeaderCss = await fs.promises.readFile(
          new URL("./expected.header.css", import.meta.url),
          "utf-8",
        );
        expectedFooterCss = await fs.promises.readFile(
          new URL("./expected.footer.css", import.meta.url),
          "utf-8",
        );
      });

      // https://github.com/ProjectEvergreen/greenwood/issues/1792
      it("should prerender CSS Modules across multiple pages (somewhat) validating that there are no concurrent build issues", async function () {
        const aboutDom = await JSDOM.fromFile(
          fileURLToPath(new URL("about/index.html", this.context.publicDir)),
        );
        const styleText = aboutDom.window.document.querySelector("head style").textContent;
        const bodyHtml = aboutDom.window.document.querySelector("body").innerHTML;

        expect(styleText).to.match(new RegExp(`\\.header-${HASH_REGEX}-container`));
        expect(styleText).to.match(new RegExp(`\\.footer-${HASH_REGEX}-footer`));
        expect(bodyHtml).to.match(new RegExp(`class="header-${HASH_REGEX}-container"`));
        expect(bodyHtml).to.match(new RegExp(`class="footer-${HASH_REGEX}-footer"`));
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

        it("should have the source <app-header> CSS class names as scoped class names output in the SSR'd HTML", () => {
          const bodyHtml = dom.window.document.querySelector("body").innerHTML;
          for (const name of HEADER_CLASSES) {
            expect(bodyHtml).to.contain(`class="header-${headerHash}-${name}"`);
          }
          expect(bodyHtml).not.to.contain("undefined");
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
        });
      });

      describe("Footer component with CSS Modules", () => {
        it("should have the expected scoped CSS inlined in a <style> tag", () => {
          const styles = dom.window.document.querySelectorAll("head style");
          const styleText = styles[0].textContent;
          expect(styles.length).to.equal(1);
          expect(footerHash).to.be.a("string");
          const expected = expectedFooterCss.trim().replaceAll("[placeholder]", footerHash);
          expect(styleText).to.contain(expected);
        });

        it("should have the source <app-footer> CSS class names as scoped class names inlined in a <style> tag", () => {
          const styles = dom.window.document.querySelectorAll("head style");
          const styleText = styles[0].textContent;
          for (const name of FOOTER_CLASSES) {
            expect(styleText).to.contain(`.footer-${footerHash}-${name}`);
          }
          expect(styleText).not.to.contain("undefined");
        });

        it("should have the source <app-footer> CSS class names as scoped class names output in the SSR'd HTML", () => {
          const bodyHtml = dom.window.document.querySelector("body").innerHTML;
          for (const name of FOOTER_CLASSES) {
            expect(bodyHtml).to.contain(`class="footer-${footerHash}-${name}"`);
          }
          expect(bodyHtml).not.to.contain("undefined");
        });

        describe("JavaScript bundling referencing a CSS Module", function () {
          let bundles;
          let modules;
          let contents;

          before(async function () {
            bundles = glob.sync(fileURLToPath(new URL("footer*.*.js", this.context.publicDir)));
            modules = glob.sync(fileURLToPath(new URL("footer*.css", this.context.publicDir)));
            contents = fs.readFileSync(bundles[0], "utf-8");
          });

          it("should only emit one <app-footer> bundle", () => {
            expect(bundles.length).to.equal(1);
          });

          it("should NOT emit a module.css file", () => {
            expect(modules.length).to.equal(0);
          });

          it("should not have any references to CSS modules in the JavaScript bundle", function () {
            expect(contents).to.not.contain('from"/footer.module');
          });

          it("should have transformed class names in the JavaScript bundle", function () {
            for (const name of FOOTER_CLASSES) {
              expect(contents).to.contain(`class="footer-${footerHash}-${name}"`);
            }
          });

          it("should not have any references to 'undefined' in the JavaScript bundle", function () {
            expect(contents).to.not.contain("undefined");
          });
        });
      });

      describe("Logo component nested in <app-header> component", () => {
        it("should have the expected logo CSS inlined into the style tag", () => {
          const styles = dom.window.document.querySelectorAll("head style");
          const styleText = styles[0].textContent.replace(/\s+/g, "").replace(/;/g, "");
          const expectedStyles = `.logo-${HASH_REGEX}-container{display:flex}.logo-${HASH_REGEX}-logo{width:100%display:inline-block`;

          expect(styleText).to.match(new RegExp(expectedStyles));
        });

        it("should have the expected logo CSS class names in the HTML", () => {
          const classNames = [
            new RegExp(`class="logo-${HASH_REGEX}-container"`),
            new RegExp(`class="logo-${HASH_REGEX}-logo"`),
          ];
          const bodyHtml = dom.window.document.querySelector("body").innerHTML;

          classNames.forEach((name) => {
            expect(bodyHtml).to.match(name);
          });
        });
      });
    });
  });

  after(async function () {
    implementation.prototype._updateAStyleBlock = updateAStyleBlockRef;

    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
