/*
 * Use Case
 * Run Greenwood with the Netlify adapter plugin that uses dynamic file-based routing.
 *
 * User Result
 * Should generate a static Greenwood build with serverless and edge functions output.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * import { greenwoodPluginAdapterNetlify } from '@greenwood/plugin-adapter-netlify';
 *
 * {
 *   plugins: [{
 *     greenwoodPluginAdapterNetlify()
 *   }]
 * }
 *
 * User Workspace
 *  src/
 *   pages/
 *     api/
 *       product/
 *         [product-id].js
 *     artists/
 *       [name].js # uses getStaticPaths
 *     blog/
 *       [post-slug].js
 *     event/
 *       title.js # has staticExport = true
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
  const LABEL = "Netlify Adapter plugin output";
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

    describe("Default Output", function () {
      let zipFiles;
      let redirectsFile;

      before(async function () {
        zipFiles = await Array.fromAsync(fs.glob("*.zip", { cwd: netlifyFunctionsOutputUrl }));
        redirectsFile = await Array.fromAsync(fs.glob("public/_redirects", { cwd: outputUrl }));
      });

      it("should have the expected number of generated zip files for each function", function () {
        expect(zipFiles.length).to.be.equal(2);
      });

      it("should output the expected number of serverless function API zip files", function () {
        expect(
          zipFiles.filter((file) => path.basename(file).startsWith("api-")).length,
        ).to.be.equal(1);
      });

      it("should output the expected number of serverless function SSR page zip files", function () {
        expect(zipFiles.filter((file) => !path.basename(file).includes("api-")).length).to.be.equal(
          1,
        );
      });

      it("should output a _redirects file", function () {
        expect(redirectsFile.length).to.be.equal(1);
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1955
    describe("A Dynamic API Route adapter with a hyphenated segment name", function () {
      let apiFunctions;

      before(async function () {
        apiFunctions = await Array.fromAsync(
          fs.glob("api-product--product-id-.zip", { cwd: netlifyFunctionsOutputUrl }),
        );
      });

      it("should output one API route as a serverless function zip file", function () {
        expect(apiFunctions.length).to.be.equal(1);
      });

      it("should return the expected response when the serverless adapter entry point handler is invoked", async function () {
        const param = 33;
        const name = path.basename(apiFunctions[0]).replace(".zip", "");

        await extract(new URL(`./${apiFunctions[0]}`, netlifyFunctionsOutputUrl), {
          dir: fileURLToPath(new URL(`${name}/`, netlifyFunctionsOutputUrl)),
        });
        const { handler } = await import(
          new URL(`./${name}/${name}.js`, netlifyFunctionsOutputUrl)
        );
        const response = await handler(
          {
            rawUrl: `${hostname}/api/product/${param}`,
            httpMethod: "GET",
          },
          {},
        );
        const { statusCode, body } = response;

        expect(statusCode).to.be.equal(200);
        expect(body).to.be.equal(`Product id is => ${param}`);
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1955
    describe("A Dynamic SSR Page adapter with a hyphenated segment name", function () {
      const slug = "my-first-blog-post";
      let pageFunctions;

      before(async function () {
        pageFunctions = await Array.fromAsync(
          fs.glob("blog--post-slug-.zip", { cwd: netlifyFunctionsOutputUrl }),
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
            rawUrl: `${hostname}/blog/${slug}/`,
            httpMethod: "GET",
          },
          {},
        );
        const { statusCode, body, headers } = response;
        const dom = new JSDOM(body);
        const headings = dom.window.document.querySelectorAll("body > h1");

        expect(statusCode).to.be.equal(200);
        expect(headers.get("content-type")).to.be.equal("text/html");
        expect(headings.length).to.be.equal(1);
        expect(headings[0].textContent).to.be.equal(slug);
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1737
    describe("An SSR page using getStaticPaths for its dynamic route segment", function () {
      let staticPathsFunctions;
      let redirectsFileContents;

      before(async function () {
        staticPathsFunctions = await Array.fromAsync(
          fs.glob("artists*.zip", { cwd: netlifyFunctionsOutputUrl }),
        );
        redirectsFileContents = await fs.readFile(new URL("public/_redirects", outputUrl), "utf-8");
      });

      it("should not output a serverless function zip file for the route", function () {
        expect(staticPathsFunctions.length).to.equal(0);
      });

      // with no redirect rule, non-enumerated values fall through to the platform's static 404
      it("should not output a redirect rule for the dynamic segment", function () {
        expect(redirectsFileContents).to.not.contain("artists");
      });

      it("should output static HTML for each path enumerated from getStaticPaths", async function () {
        for (const name of ["foo", "bar", "baz"]) {
          const html = await fs.readFile(
            new URL(`public/artists/${encodeURIComponent(name)}/index.html`, outputUrl),
            "utf-8",
          );

          expect(html).to.contain("Some Artists Page");
        }
      });
    });

    describe("_redirects file contents", function () {
      let redirectsFileContents;

      before(async function () {
        redirectsFileContents = await fs.readFile(new URL("public/_redirects", outputUrl), "utf-8");
      });

      it("should return the expected response when the serverless adapter entry point handler is invoked", async function () {
        expect(redirectsFileContents).to.be.equal(
          `/blog/:param /.netlify/functions/blog--post-slug- 200
/api/product/:param /.netlify/functions/api-product--product-id- 200
`,
        );
      });
    });
  });

  after(async function () {
    await runner.teardown([new URL("netlify", outputUrl), ...getOutputTeardownFiles(outputUrl)]);
  });
});
