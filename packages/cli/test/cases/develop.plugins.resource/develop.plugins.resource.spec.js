/*
 * Use Case
 * Run Greenwood develop command with a custom resource plugin for CSS and JavaScript.
 *
 * User Result
 * Should start the development server and apply the plugin to inline <style> and <script> tags the same as linked files.
 *
 * User Command
 * greenwood develop
 *
 * User Config
 * {
 *   plugins: [{
 *     type: 'resource',
 *     name: 'plugin-mark',
 *     provider: () => new MarkResource()
 *   }]
 * }
 *
 * User Workspace
 * src/
 *   images/
 *     dot.svg
 *   layouts/
 *     app.html
 *     ssr.html
 *   pages/
 *     api/
 *       fragment.js
 *     index.html
 *     ssr.js
 *   scripts/
 *     main.js
 *   styles/
 *     main.css
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";

// https://github.com/ProjectEvergreen/greenwood/issues/534
describe("Develop Greenwood With: ", function () {
  const LABEL = "Custom Resource Plugin and Inline Tags";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let runner;
  let hostname;

  before(function () {
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);

      hostname = await startServer(runner, cliUrl, "develop");
    });

    describe("Linked resources", function () {
      it("should apply the plugin to the stylesheet", async function () {
        const response = await fetch(`${hostname}/styles/main.css`);

        expect(await response.text()).to.contain("transformed");
      });

      it("should apply the plugin to the script", async function () {
        const response = await fetch(`${hostname}/scripts/main.js`);

        expect(await response.text()).to.contain("main transformed");
      });
    });

    describe("Static page with inline tags", function () {
      let response;
      let document;

      before(async function () {
        response = await fetch(`${hostname}/`);
        document = new JSDOM(await response.text()).window.document;
      });

      it("should return a 200 HTML response", function () {
        expect(response.status).to.equal(200);
        expect(response.headers.get("content-type")).to.equal("text/html");
      });

      it("should apply the plugin to inline <style> tags from the page and its layout", function () {
        expect(document.querySelector("style#inline").textContent).to.contain(
          "content:'transformed'",
        );
        expect(document.querySelector("style#app-layout").textContent).to.contain(
          "content:'transformed'",
        );
      });

      it("should resolve relative urls in an inline <style> tag from the workspace", async function () {
        const css = document.querySelector("style#inline").textContent;

        expect(css).to.contain("url('/images/dot.svg')");
        expect((await fetch(`${hostname}/images/dot.svg`)).status).to.equal(200);
      });

      it("should keep same document references in an inline <style> tag", function () {
        expect(document.querySelector("style#inline").textContent).to.contain("url('#gradient')");
      });

      it("should apply the plugin to an inline module <script> and keep its relative import", function () {
        const script = document.querySelector("script#inline-module").textContent;

        expect(script).to.contain('import { name } from "../scripts/main.js";');
        expect(script).to.contain('"inline transformed"');
      });

      it("should keep special replacement patterns and closing tags from a plugin inside the <script>", function () {
        expect(document.querySelector("script#inline-module").textContent).to.contain(
          '"$& <\\/script>", name);',
        );
      });

      it("should apply the plugin to an inline classic <script> in the <body>", function () {
        expect(document.querySelector("body script#inline-classic").textContent).to.contain(
          "classic transformed",
        );
      });

      it("should not change an inline <script> with optimization set to none", function () {
        expect(document.querySelector("script#unoptimized").textContent).to.contain(
          "unoptimized __MARK__",
        );
      });

      it("should not change scripts that are not JavaScript", function () {
        const json = document.querySelector('script[type="application/json"]');
        const speculationRules = document.querySelector('script[type="speculationrules"]');

        expect(JSON.parse(json.textContent)).to.deep.equal({ name: "__MARK__" });
        expect(JSON.parse(speculationRules.textContent)).to.deep.equal({
          prefetch: [{ urls: ["/__MARK__/"] }],
        });
      });

      it("should serve an inline tag as is when a plugin fails to process it", function () {
        expect(document.querySelector("style#error").textContent).to.contain(
          'content: "__ERROR__";',
        );
      });

      it("should not change the scripts Greenwood adds", function () {
        expect(document.querySelector('script[data-gwd="base-path"]').textContent).to.equal(
          "globalThis.__GWD_BASE_PATH__ = '';",
        );
        expect(document.querySelectorAll('script[src*="livereload.js"]').length).to.equal(1);
      });
    });

    describe("SSR page with inline tags", function () {
      let contents;
      let document;

      before(async function () {
        const response = await fetch(`${hostname}/ssr/`);

        contents = await response.text();
        document = new JSDOM(contents).window.document;
      });

      it("should apply the plugin to an inline <style> tag in the <head> of the layout", function () {
        expect(document.querySelector("head style#app-layout").textContent).to.contain(
          "content:'transformed'",
        );
      });

      it("should apply the plugin to inline tags in the <body> of the app and page layouts", function () {
        expect(document.querySelector("body script#app-layout-body").textContent).to.contain(
          "layout transformed",
        );
        expect(document.querySelector("body style#page-layout").textContent).to.contain(
          "content:'transformed'",
        );
      });

      it("should not change inline tags in the server rendered content", function () {
        expect(document.querySelector("main > script#ssr-content").textContent).to.equal(
          'console.log("__MARK__");',
        );
        expect(document.querySelector("main > style#ssr-style").textContent).to.equal(
          'h1::before { content: "__MARK__"; }',
        );
      });

      it("should not leave Greenwood's markers in the response", function () {
        expect(contents).to.not.contain("greenwood-rendered");
      });
    });

    describe("API route that returns HTML", function () {
      it("should return the response unchanged", async function () {
        const response = await fetch(`${hostname}/api/fragment`);

        expect(await response.text()).to.equal(
          '<style>p::before { content: "__MARK__"; }</style><script>console.log("__MARK__")</script>',
        );
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
