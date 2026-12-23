/*
 * Use Case
 * Run Greenwood develop with prerendering enabled for Markdown pages.
 *
 * User Result
 * Should prerender components imported through Markdown frontmatter and remove their static scripts.
 *
 * User Command
 * greenwood develop
 *
 * User Config
 * import { greenwoodPluginMarkdown } from '@greenwood/plugin-markdown';
 *
 * {
 *   prerender: true,
 *   plugins: [greenwoodPluginMarkdown()]
 * }
 *
 * User Workspace
 * src/
 *   components/
 *     header.js
 *   pages/
 *     index.md
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";

describe("Develop Greenwood With: ", function () {
  const LABEL = "Markdown Prerendering";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let hostname;
  let runner;

  before(function () {
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);

      hostname = await startServer(runner, cliUrl, "develop");
    });

    describe("Markdown page with frontmatter imports", function () {
      let response;
      let dom;

      before(async function () {
        response = await fetch(`${hostname}/`);
        const body = await response.text();
        dom = new JSDOM(body);
      });

      it("should return a 200 status", function () {
        expect(response.status).to.equal(200);
      });

      it("should prerender the imported component and remove its static script", function () {
        expect(dom.window.document.querySelector("h1").textContent).to.equal(
          "Markdown prerendering",
        );
        expect(dom.window.document.querySelector("app-header header").textContent).to.equal(
          "Prerendered Markdown header",
        );
        expect(dom.window.document.querySelector('script[src="/components/header.js"]')).to.equal(
          null,
        );
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
