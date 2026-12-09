/*
 * Use Case
 * Run Greenwood with the Netlify adapter plugin, a custom base path and dynamic file-based routing.
 *
 * User Result
 * Should generate a static Greenwood build with serverless functions output and redirects that include the base path.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * import { greenwoodPluginAdapterNetlify } from '@greenwood/plugin-adapter-netlify';
 *
 * {
 *   basePath: '/my-app',
 *   plugins: [{
 *     greenwoodPluginAdapterNetlify()
 *   }]
 * }
 *
 * User Workspace
 * src/
 *   pages/
 *     blog/
 *       [slug].js
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { JSDOM } from "jsdom";
import path from "node:path";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";
import extract from "extract-zip";

describe("Build Greenwood With: ", function () {
  const LABEL = "Netlify Adapter plugin output w/ base path configuration and dynamic routing";
  const basePath = "/my-app";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const netlifyFunctionsOutputUrl = new URL("./netlify/functions/", import.meta.url);
  const hostname = "http://www.example.com";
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

    describe("A Dynamic SSR Page adapter", function () {
      const slug = "my-first-blog-post";
      let pageFunctions;

      before(async function () {
        pageFunctions = await Array.fromAsync(
          fs.glob("blog--slug-.zip", { cwd: netlifyFunctionsOutputUrl }),
        );
      });

      it("should output one SSR page as a serverless function zip file", function () {
        expect(pageFunctions.length).to.be.equal(1);
      });

      it("should return the expected response when the serverless adapter entry point handler is invoked", async function () {
        const name = path.basename(pageFunctions[0]).replace(".zip", "");

        await extract(new URL(`./${pageFunctions[0]}`, netlifyFunctionsOutputUrl), {
          dir: fileURLToPath(new URL(`${name}/`, netlifyFunctionsOutputUrl)),
        });
        const { handler } = await import(
          new URL(`./${name}/${name}.js`, netlifyFunctionsOutputUrl)
        );
        const response = await handler(
          {
            rawUrl: `${hostname}${basePath}/blog/${slug}/`,
            httpMethod: "GET",
          },
          {},
        );
        const { statusCode, body } = response;
        const dom = new JSDOM(body);
        const headings = dom.window.document.querySelectorAll("body > h1");

        expect(statusCode).to.be.equal(200);
        expect(headings.length).to.be.equal(1);
        expect(headings[0].textContent).to.be.equal(slug);
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1902
    describe("_redirects file contents", function () {
      let redirectsFileContents;

      before(async function () {
        redirectsFileContents = await fs.readFile(new URL("public/_redirects", outputUrl), "utf-8");
      });

      it("should include the base path in the redirect rule for the dynamic route", function () {
        expect(redirectsFileContents).to.be.equal(
          `${basePath}/blog/:slug /.netlify/functions/blog--slug- 200
`,
        );
      });
    });
  });

  after(async function () {
    await runner.teardown([new URL("netlify", outputUrl), ...getOutputTeardownFiles(outputUrl)]);
  });
});
