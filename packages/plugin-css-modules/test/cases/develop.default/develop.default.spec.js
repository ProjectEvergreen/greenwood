/*
 * Use Case
 * Run Greenwood develop with CSS Modules plugin.
 *
 * User Result
 * Should generate a Greenwood project with CSS Modules properly transformed.
 *
 * User Command
 * greenwood develop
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
import { getOutputTeardownFiles, HASH_REGEX } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";
import { implementation } from "jsdom/lib/jsdom/living/nodes/HTMLStyleElement-impl.js";

describe("Develop Greenwood With: ", function () {
  const LABEL = "Default Configuration for CSS Modules";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let hostname;
  let runner;
  let updateAStyleBlockRef;

  before(function () {
    this.context = {
      hostname,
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

      hostname = await startServer(runner, cliUrl, "develop");
      this.context.hostname = hostname;
    });

    describe("index.html with expected CSS and SSR contents", function () {
      const HEADER_CLASSES = ["container", "navBarMenu", "navBarMenuItem"];
      let dom;
      let headerHash;
      let expectedHeaderCss;

      before(async function () {
        const response = await fetch(`${hostname}/`);

        dom = new JSDOM(await response.text());
        const styleText = dom.window.document.querySelector("head style").textContent;
        headerHash = styleText.match(
          new RegExp(String.raw`\.header-(${HASH_REGEX})-container \{`),
        )?.[1];
        expectedHeaderCss = await fs.promises.readFile(
          new URL("./expected.header.css", import.meta.url),
          "utf-8",
        );
      });

      describe("Header component with CSS Modules", () => {
        it("should have the expected unminified scoped CSS inlined in a <style> tag", () => {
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

        describe("JavaScript bundling referencing a CSS Module", function () {
          let contents;

          before(async function () {
            const response = await fetch(`${hostname}/components/header/header.js`);

            contents = await response.text();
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

        describe("CSS module should be processed as ESM", function () {
          let headerModuleText;

          before(async function () {
            const response = await fetch(`${hostname}/components/header/header.module.css`);

            headerModuleText = await response.text();
          });

          it("should serve the CSS Module as ESM", function () {
            const headerModule = JSON.parse(headerModuleText.replace("export default ", ""));

            expect(Object.keys(headerModule)).to.have.members(HEADER_CLASSES);

            Object.entries(headerModule).forEach(([name, scopedName]) => {
              expect(scopedName).to.equal(`header-${headerHash}-${name}`);
            });
          });
        });
      });

      describe("Logo component nested in <app-header> component", () => {
        it("should have the expected logo CSS inlined into the style tag", () => {
          const styles = dom.window.document.querySelectorAll("head style");
          const styleText = styles[0].textContent.replace(/\s+/g, "").replace(/;/g, "");
          const expectedStyles = new RegExp(
            String.raw`.logo-${HASH_REGEX}-container{display:flex}.logo-${HASH_REGEX}-logo{width:100%display:inline-block`,
          );
          expect(styleText).to.match(expectedStyles);
        });
      });
    });
  });

  after(async function () {
    implementation.prototype._updateAStyleBlock = updateAStyleBlockRef;

    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
