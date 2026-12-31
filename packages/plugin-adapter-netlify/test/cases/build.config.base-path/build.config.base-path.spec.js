/*
 * Use Case
 * Run Greenwood with the Netlify adapter plugin and a custom base path set.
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
 *   basePath: '/my-app',
 *   plugins: [{
 *     greenwoodPluginAdapterNetlify()
 *   }]
 * }
 *
 * User Workspace
 * package.json
 * src/
 *   pages/
 *     api/
 *       greeting.js
 *       product/
 *         [id].js
 *     blog/
 *       [slug].js
 *     users.js
 */
import { expect } from "chai";
import fs, { glob } from "node:fs/promises";
import { JSDOM } from "jsdom";
import path from "node:path";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";
import extract from "extract-zip";

describe("Build Greenwood With: ", function () {
  const LABEL = "Netlify Adapter plugin output w/ base path configuration";
  const basePath = "/my-app";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const netlifyFunctionsOutputUrl = new URL("./netlify/functions/", import.meta.url);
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
        zipFiles = (await Array.fromAsync(glob("./*.zip", { cwd: netlifyFunctionsOutputUrl }))).map(
          (file) => path.join(fileURLToPath(netlifyFunctionsOutputUrl), file),
        );
        redirectsFile = await Array.fromAsync(glob("public/_redirects", { cwd: outputUrl }));
      });

      it("should output the expected number of serverless function zip files", function () {
        expect(zipFiles.length).to.be.equal(4);
      });

      it("should output the expected number of serverless function API zip files", function () {
        expect(
          zipFiles.filter((file) => path.basename(file).startsWith("api-")).length,
        ).to.be.equal(2);
      });

      it("should output the expected number of serverless function SSR page zip files", function () {
        expect(
          zipFiles.filter((file) => !path.basename(file).startsWith("api-")).length,
        ).to.be.equal(2);
      });

      it("should output a _redirects file", function () {
        expect(redirectsFile.length).to.be.equal(1);
      });
    });

    describe("Greeting API Route adapter", function () {
      let apiFunctions;

      before(async function () {
        apiFunctions = (
          await Array.fromAsync(glob("./api-greeting.zip", { cwd: netlifyFunctionsOutputUrl }))
        ).map((file) => path.join(fileURLToPath(netlifyFunctionsOutputUrl), file));
      });

      it("should output one API route as a serverless function zip file", function () {
        expect(apiFunctions.length).to.be.equal(1);
      });

      it("should return the expected response when the serverless adapter entry point handler is invoked", async function () {
        const param = "Greenwood";
        const name = path.basename(apiFunctions[0]).replace(".zip", "");

        await extract(apiFunctions[0], {
          dir: fileURLToPath(new URL(`${name}/`, netlifyFunctionsOutputUrl)),
        });
        const { handler } = await import(
          new URL(`./${name}/${name}.js`, netlifyFunctionsOutputUrl)
        );
        const response = await handler(
          {
            rawUrl: `http://www.example.com${basePath}/api/greeting?name=${param}`,
            httpMethod: "GET",
          },
          {},
        );
        const { statusCode, body, headers } = response;

        expect(statusCode).to.be.equal(200);
        expect(headers.get("content-type")).to.be.equal("application/json");
        expect(JSON.parse(body).message).to.be.equal(`Hello ${param}!`);
      });
    });

    describe("Dynamic API Route adapter", function () {
      let apiFunctions;

      before(async function () {
        apiFunctions = (
          await Array.fromAsync(glob("./api-product--id-.zip", { cwd: netlifyFunctionsOutputUrl }))
        ).map((file) => path.join(fileURLToPath(netlifyFunctionsOutputUrl), file));
      });

      it("should output one API route as a serverless function zip file", function () {
        expect(apiFunctions.length).to.be.equal(1);
      });

      it("should pass the product ID from the base path URL to the API handler", async function () {
        const id = 33;
        const name = path.basename(apiFunctions[0]).replace(".zip", "");

        await extract(apiFunctions[0], {
          dir: fileURLToPath(new URL(`${name}/`, netlifyFunctionsOutputUrl)),
        });
        const { handler } = await import(
          new URL(`./${name}/${name}.js`, netlifyFunctionsOutputUrl)
        );
        const { statusCode, body } = await handler(
          {
            rawUrl: `http://www.example.com${basePath}/api/product/${id}`,
            httpMethod: "GET",
          },
          {},
        );

        expect(statusCode).to.be.equal(200);
        expect(body).to.be.equal(`Product id is => ${id}`);
      });
    });

    describe("Users SSR Page adapter", function () {
      let pageFunctions;

      before(async function () {
        pageFunctions = (await Array.fromAsync(glob("./*.zip", { cwd: netlifyFunctionsOutputUrl })))
          .map((file) => path.join(fileURLToPath(netlifyFunctionsOutputUrl), file))
          .filter((zipFile) => path.basename(zipFile).startsWith("users"));
      });

      it("should output one SSR page as a serverless function zip file", function () {
        expect(pageFunctions.length).to.be.equal(1);
      });

      it("should return the expected response when the serverless adapter entry point handler is invoked", async function () {
        const name = path.basename(pageFunctions[0]).replace(".zip", "");
        const count = 1;

        await extract(pageFunctions[0], {
          dir: fileURLToPath(new URL(`${name}/`, netlifyFunctionsOutputUrl)),
        });
        const { handler } = await import(
          new URL(`./${name}/${name}.js`, netlifyFunctionsOutputUrl)
        );
        const response = await handler(
          {
            rawUrl: `http://www.example.com${basePath}/users/`,
            httpMethod: "GET",
          },
          {},
        );
        const { statusCode, body, headers } = response;
        const dom = new JSDOM(body);
        const articleTags = dom.window.document.querySelectorAll("body > article");
        const headings = dom.window.document.querySelectorAll("body > h1");

        expect(statusCode).to.be.equal(200);
        expect(headers.get("content-type")).to.be.equal("text/html");
        expect(articleTags.length).to.be.equal(count);
        expect(headings.length).to.be.equal(1);
        expect(headings[0].textContent).to.be.equal(`List of Users: ${count}`);
      });
    });

    describe("Dynamic SSR Page adapter", function () {
      let pageFunctions;

      before(async function () {
        pageFunctions = (
          await Array.fromAsync(glob("./blog--slug-.zip", { cwd: netlifyFunctionsOutputUrl }))
        ).map((file) => path.join(fileURLToPath(netlifyFunctionsOutputUrl), file));
      });

      it("should output one SSR page as a serverless function zip file", function () {
        expect(pageFunctions.length).to.be.equal(1);
      });

      it("should return the expected response when the serverless adapter entry point handler is invoked", async function () {
        const slug = "my-first-blog-post";
        const name = path.basename(pageFunctions[0]).replace(".zip", "");

        await extract(pageFunctions[0], {
          dir: fileURLToPath(new URL(`${name}/`, netlifyFunctionsOutputUrl)),
        });
        const { handler } = await import(
          new URL(`./${name}/${name}.js`, netlifyFunctionsOutputUrl)
        );
        const response = await handler(
          {
            rawUrl: `http://www.example.com${basePath}/blog/${slug}/`,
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

      it("should prefix all page and API redirect rules with the base path", function () {
        expect(redirectsFileContents).to.be.equal(
          `${basePath}/blog/:slug /.netlify/functions/blog--slug- 200
${basePath}/users/ /.netlify/functions/users 200
${basePath}/api/greeting /.netlify/functions/api-greeting 200
${basePath}/api/product/:id /.netlify/functions/api-product--id- 200
`,
        );
      });
    });
  });

  after(async function () {
    await runner.teardown([new URL("netlify", outputUrl), ...getOutputTeardownFiles(outputUrl)]);
  });
});
