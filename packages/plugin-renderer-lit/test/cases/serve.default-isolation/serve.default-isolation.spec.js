/*
 * Use Case
 * Run Greenwood with isolated Lit SSR pages and an API route using dynamic file-based routing.
 *
 * User Result
 * Should preserve dynamic route params for an API route, getBody, and a default export LitElement.
 *
 * User Command
 * greenwood build && greenwood serve
 *
 * User Config
 * import { greenwoodPluginRendererLit } from '@greenwood/plugin-renderer-lit';
 *
 * {
 *   isolation: true,
 *   plugins: [greenwoodPluginRendererLit()]
 * }
 *
 * User Workspace
 *  src/
 *   pages/
 *     api/
 *       product/
 *         [id].js
 *     artist/
 *       [name].js # getBody
 *     product/
 *       [id].js # default export
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";

describe("Serve Greenwood With: ", function () {
  const LABEL = "Custom Lit Renderer for SSR With Isolation";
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
      await runner.runCommand(cliUrl, { args: "build" });

      hostname = await startServer(runner, cliUrl, "serve");
    });

    it("should pass dynamic params to an isolated API route rendering Lit HTML", async function () {
      for (const id of ["1", "2"]) {
        const response = await fetch(`${hostname}/api/product/${id}`);
        const dom = new JSDOM(await response.text());

        expect(response.status).to.equal(200);
        expect(response.headers.get("content-type")).to.equal("text/html");
        expect(dom.window.document.querySelector("h1").textContent).to.equal(`Product ID: ${id}`);
      }
    });

    it("should pass dynamic params to an isolated SSR page using getBody", async function () {
      for (const name of ["analog", "another-artist"]) {
        const response = await fetch(`${hostname}/artist/${name}/`);
        const dom = new JSDOM(await response.text());

        expect(response.status).to.equal(200);
        expect(dom.window.document.querySelector("h1").textContent).to.equal(`Artist: ${name}`);
      }
    });

    it("should pass dynamic params to an isolated SSR page using a default-export LitElement", async function () {
      for (const id of ["1", "2"]) {
        const response = await fetch(`${hostname}/product/${id}/`);
        const dom = new JSDOM(await response.text());

        expect(response.status).to.equal(200);
        expect(dom.window.document.querySelector("p").textContent).to.equal(`Product ID: ${id}`);
      }
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
