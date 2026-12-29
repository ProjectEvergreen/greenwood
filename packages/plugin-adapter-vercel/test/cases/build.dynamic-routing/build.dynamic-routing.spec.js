/*
 * Use Case
 * Run Greenwood with SSR routes and API route that uses dynamic file-based routing.
 *
 * User Result
 * Should serve a Greenwood project that can handle dynamic segments in page and API routes.
 *
 * User Command
 * greenwood serve
 *
 * User Config
 * {}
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
 *       featured.html
 *     event/
 *       title.js # has staticExport = true
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import path from "node:path";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("Build Greenwood With: ", function () {
  const LABEL = "Vercel Adapter with Dynamic Routing";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const vercelOutputFolder = new URL("./.vercel/output/", import.meta.url);
  const vercelFunctionsOutputUrl = new URL("./functions/", vercelOutputFolder);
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
      let configFile;
      let functionFolders;

      before(async function () {
        configFile = await fs.readFile(new URL("./config.json", vercelOutputFolder), "utf-8");
        functionFolders = await Array.fromAsync(
          fs.glob("**/*.func", { cwd: vercelFunctionsOutputUrl }),
        );
      });

      it("should output the expected number of serverless function output folders", function () {
        expect(functionFolders.length).to.be.equal(2);
      });

      it("should output the expected configuration file for the build output", function () {
        expect(JSON.parse(configFile)).to.deep.equal({
          version: 3,
          routes: [
            {
              handle: "filesystem",
            },
            {
              src: "/blog/(?<param>[^/]+)/",
              dest: "/blog/[post-slug]",
            },
            {
              src: "/api/product/(?<param>[^/]+)",
              dest: "/api/product/[product-id]",
            },
          ],
        });
      });

      it("should output the expected package.json for each serverless function", async function () {
        for (const folder of functionFolders) {
          const packageJson = await fs.readFile(
            path.resolve(fileURLToPath(vercelFunctionsOutputUrl), folder, "package.json"),
            "utf-8",
          );

          expect(packageJson).to.be.equal('{"type":"module"}');
        }
      });

      it("should output the expected .vc-config.json for each serverless function", async function () {
        for (const folder of functionFolders) {
          const vcConfig = await fs.readFile(
            path.resolve(fileURLToPath(vercelFunctionsOutputUrl), folder, ".vc-config.json"),
            "utf-8",
          );

          expect(vcConfig).to.be.equal(
            '{"runtime":"nodejs24.x","handler":"index.js","launcherType":"Nodejs","shouldAddHelpers":true}',
          );
        }
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1955
    describe("An SSR page with a hyphenated dynamic route segment", function () {
      it("should return the expected response when the serverless adapter entry point handler is invoked", async function () {
        const handler = (
          await import(new URL("./blog/[post-slug].func/index.js", vercelFunctionsOutputUrl))
        ).default;
        const response = {
          headers: new Headers(),
        };
        const slug = "my-first-blog-post";

        await handler(
          {
            url: `${hostname}/blog/${slug}/`,
            headers: {
              host: hostname,
            },
            method: "GET",
          },
          {
            status: function (code) {
              response.status = code;
            },
            send: function (body) {
              response.body = body;
            },
            setHeader: function (key, value) {
              response.headers.set(key, value);
            },
          },
        );

        const { status, body, headers } = response;
        const dom = new JSDOM(body);
        const headings = dom.window.document.querySelectorAll("body > h1");

        expect(status).to.be.equal(200);
        expect(headings.length).to.be.equal(1);
        expect(headings[0].textContent).to.be.equal(slug);
        expect(headers.get("content-type")).to.be.equal("text/html");
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1906
    describe("A static page next to an SSR page with a dynamic route segment", function () {
      it("should output static HTML for the static page", async function () {
        const html = await fs.readFile(
          new URL("./static/blog/featured/index.html", vercelOutputFolder),
          "utf-8",
        );

        expect(html).to.contain("<h1>Static featured post</h1>");
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1737
    describe("An SSR page using getStaticPaths for its dynamic route segment", function () {
      let configFile;
      let functionFolders;

      before(async function () {
        configFile = await fs.readFile(new URL("./config.json", vercelOutputFolder), "utf-8");
        functionFolders = await Array.fromAsync(
          fs.glob("**/*.func", { cwd: vercelFunctionsOutputUrl }),
        );
      });

      it("should not output a serverless function for the route", function () {
        expect(functionFolders.filter((folder) => folder.includes("artists")).length).to.equal(0);
      });

      // with no route rule, non-enumerated values fall through to the platform's static 404
      it("should not output a route rule for the dynamic segment", function () {
        expect(configFile).to.not.contain("artists");
      });

      it("should output static HTML for each path enumerated from getStaticPaths", async function () {
        for (const name of ["foo", "bar", "baz"]) {
          const html = await fs.readFile(
            new URL(`./static/artists/${name}/index.html`, vercelOutputFolder),
            "utf-8",
          );

          expect(html).to.contain("Some Artists Page");
        }
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1955
    describe("Dynamic API Route adapter with a hyphenated segment name", function () {
      it("should return the expected response when the serverless adapter entry point handler is invoked", async function () {
        const handler = (
          await import(
            new URL("./api/product/[product-id].func/index.js", vercelFunctionsOutputUrl)
          )
        ).default;
        const param = 33;
        const response = {
          headers: new Headers(),
        };

        await handler(
          {
            url: `${hostname}/api/product/${param}`,
            headers: {
              host: hostname,
            },
            method: "GET",
          },
          {
            status: function (code) {
              response.status = code;
            },
            send: function (body) {
              response.body = body;
            },
            setHeader: function (key, value) {
              response.headers.set(key, value);
            },
          },
        );
        const { status, body } = response;

        expect(status).to.be.equal(200);
        expect(body).to.be.equal(`Product id is => ${param}`);
      });
    });
  });

  after(async function () {
    await runner.teardown([new URL(".vercel", outputUrl), ...getOutputTeardownFiles(outputUrl)]);
  });
});
