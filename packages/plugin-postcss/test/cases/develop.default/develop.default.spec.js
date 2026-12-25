/*
 * Use Case
 * Run Greenwood develop command with a custom PostCSS config.
 *
 * User Result
 * Should start the development server and process linked and inline CSS with PostCSS.
 *
 * User Command
 * greenwood develop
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
 *   styles/
 *     main.css
 *  postcss.config.js
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";

describe("Develop Greenwood With: ", function () {
  const LABEL = "Custom PostCSS configuration";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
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

    it("should process a linked CSS file", async function () {
      const response = await fetch(`${hostname}/styles/main.css`);

      expect(await response.text()).to.equal("h1{color:rebeccapurple}");
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/534
    it("should process an inline <style> tag", async function () {
      const response = await fetch(`${hostname}/`);
      const dom = new JSDOM(await response.text());

      expect(dom.window.document.querySelector("head > style").textContent).to.equal(
        "p{color:rebeccapurple}",
      );
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
