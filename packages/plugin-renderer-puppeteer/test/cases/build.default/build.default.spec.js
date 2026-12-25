/*
 * Use Case
 * Run Greenwood build command when using the puppeteer renderer plugin for prerendering.
 *
 * User Result
 * Should generate a Greenwood build with puppeteer generated output for Web Components.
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
 *     header.js
 *   pages/
 *     index.html
 *   scripts/
 *     main.js
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import glob from "glob-promise";
import { JSDOM } from "jsdom";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { getOutputTeardownFiles, HASH_REGEX } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("Build Greenwood With: ", function () {
  const LABEL = "Puppeteer prerendering enabled";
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

    describe("Default output for index.html", function () {
      let dom;
      let raw;

      before(async function () {
        const outputFile = new URL("index.html", this.context.publicDir);

        raw = await fs.readFile(outputFile, "utf-8");
        dom = await JSDOM.fromFile(fileURLToPath(outputFile));
      });

      describe("head section tags", function () {
        it("should have a <title> tag in the <head>", function () {
          const title = dom.window.document.querySelector("head title").textContent;

          expect(title).to.be.equal("My App");
        });

        it("should keep the unresolved body style and the app-header placeholder", function () {
          const styles = dom.window.document.querySelectorAll("head > style:not([scope])");

          expect(raw).to.contain("<!-- Shady DOM styles for app-header -->");
          expect(styles.length).to.equal(1);
          expect(styles[0].textContent).to.contain("body[unresolved]");
        });

        // https://github.com/ProjectEvergreen/greenwood/issues/1891
        it("should keep the scoped style with CSS rules and its placeholder comment", function () {
          const styles = dom.window.document.querySelectorAll('head > style[scope="app-card"]');

          expect(raw).to.contain("<!-- Shady DOM styles for app-card -->");
          expect(styles.length).to.equal(1);
          expect(styles[0].textContent).to.equal("h2.app-card{color:red}");
        });

        it("should remove the scoped style with no CSS rules and its placeholder comment", function () {
          const styles = dom.window.document.querySelectorAll(
            'head > style[scope="app-container"]',
          );

          expect(raw).to.not.contain("<!-- Shady DOM styles for app-container -->");
          expect(styles.length).to.equal(0);
        });
      });

      it("should contain the expected number of javascript files in the output directory", async function () {
        expect(
          await glob.promise(fileURLToPath(new URL("*.js", this.context.publicDir))),
        ).to.have.lengthOf(3);
      });

      it("should have the expected output from main.js for lit (ESM) in the page output", async function () {
        const litOutput = dom.window.document.querySelectorAll("body > .output-lit");

        expect(litOutput.length).to.be.equal(1);
        expect(litOutput[0].textContent).to.be.equal("import from lit W29iamVjdCBIVE1M");
      });

      it("should have the expected output from main.js for lodash-es (ESM) in the page output", async function () {
        const litOutput = dom.window.document.querySelectorAll("body > .output-lodash");

        expect(litOutput.length).to.be.equal(1);
        expect(litOutput[0].textContent).to.be.equal('import from lodash-es {"a":1,"b":2}');
      });

      it("should have the expected output from main.js for pwa-helpers (ESM) in the page output", async function () {
        const litOutput = dom.window.document.querySelectorAll("body > .output-pwa");

        expect(litOutput.length).to.be.equal(1);
        expect(litOutput[0].textContent).to.be.equal("import from pwa-helpers KGNvbWJpbmVSZWR1");
      });

      it("should have the expected output from main.js for Redux (MJS) in the page output", async function () {
        const reduxOutput = dom.window.document.querySelectorAll("body > .output-redux");

        expect(reduxOutput.length).to.be.equal(1);
        expect(reduxOutput[0].textContent).to.be.equal("import from redux ZnVuY3Rpb24gY3Jl");
      });

      it("should have the expected output from the first inline <script> tag in the page output", async function () {
        const inlineScriptOutput = dom.window.document.querySelectorAll(
          "body > .output-script-inline",
        );

        expect(inlineScriptOutput.length).to.be.equal(1);
        expect(inlineScriptOutput[0].textContent).to.be.equal("script tag module inline");
      });

      it("should have the expected output from main.js for try / catch error of no error text", async function () {
        const errorOutput = dom.window.document.querySelectorAll("body > .output-error");

        expect(errorOutput.length).to.be.equal(1);
        expect(errorOutput[0].textContent).to.be.equal("");
      });

      it("should have the expected inline node_modules content in the first inline script tag which should include extra code from rollup", async function () {
        const inlineScriptTag = Array.from(
          dom.window.document.querySelectorAll("head > script:not([src])"),
        ).filter((tag) => !tag.getAttribute("data-gwd"))[0];
        const regex = new RegExp(
          `import"/lit-element\\.${HASH_REGEX}\\.js";document\\.getElementsByClassName\\("output-script-inline"\\)\\[0\\]\\.innerHTML="script tag module inline";//# sourceMappingURL=\\/${HASH_REGEX}\\.${HASH_REGEX}\\.js\\.map`,
        );
        expect(inlineScriptTag.textContent.replace("\n", "")).to.match(regex);
      });

      it("should have prerendered content from <app-header> component", function () {
        const appHeader = dom.window.document.querySelectorAll("body app-header");
        const header = dom.window.document.querySelectorAll("body header");

        expect(appHeader.length).to.equal(1);
        expect(header.length).to.equal(1);
        expect(header[0].textContent.trim()).to.equal("This is the header component.");
      });

      it("should prerender the container and its slotted card", function () {
        const container = dom.window.document.querySelectorAll("body app-container div.container");
        const heading = dom.window.document.querySelectorAll("body app-container app-card h2");

        expect(container.length).to.equal(1);
        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.equal("This is the card component.");
      });
    });

    // validates that the 404.html page's <meta> refresh directive is ignored during prerendering by Puppeteer
    // https://github.com/ProjectEvergreen/greenwood/issues/1585#issuecomment-5227293583
    describe("Default output for 404.html that has a <meta> refresh directive", function () {
      let dom;

      before(async function () {
        const outputFile = new URL("404.html", this.context.publicDir);

        dom = await JSDOM.fromFile(fileURLToPath(outputFile));
      });

      it("should ignore client-side redirects during prerendering", function () {
        const appHeader = dom.window.document.querySelector("body app-header");
        const header = appHeader.querySelector("header");

        expect(header).to.not.equal(null);
        expect(header.textContent.trim()).to.equal("This is the header component.");
        expect(dom.window.document.querySelector("h1").textContent).to.equal("Page Not Found");
      });

      it("should still retain the meta refresh tag", function () {
        const refresh = dom.window.document.querySelector('meta[http-equiv="refresh"]');

        expect(refresh).to.not.equal(null);
        expect(refresh.content).to.equal("0; url=https://www.greenwoodjs.dev");
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
