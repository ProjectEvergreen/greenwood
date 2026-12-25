/*
 * Use Case
 * Run Greenwood with the Cloudflare adapter plugin and a custom base path.
 *
 * User Result
 * Should generate Worker modules and route patterns for SSR and API routes under
 * the configured base path, preserving request queries, bodies, and responses,
 * and serve static assets under the configured base path.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * import { greenwoodPluginAdapterCloudflare } from '@greenwood/plugin-adapter-cloudflare';
 *
 * export default {
 *   basePath: '/my-app',
 *   plugins: [greenwoodPluginAdapterCloudflare()]
 * };
 *
 * User Workspace
 * greenwood.config.js
 * wrangler.toml
 * src/
 *   pages/
 *     api/
 *       nested/
 *         endpoint.js
 *       reports/
 *         q3(final).js
 *       greeting.js
 *       submit-json.js
 *     docs/
 *       install.html
 *     languages/
 *       c++.js
 *     index.html
 *     users.js
 *   styles/
 *     main.css
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Runner } from "gallinago";
import { JSDOM } from "jsdom";
import { Miniflare } from "miniflare";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";

describe("Build Greenwood With: Cloudflare Adapter and Base Path", function () {
  const outputUrl = new URL("./", import.meta.url);
  const functionsDir = new URL("./functions/", import.meta.url);
  const publicDir = new URL("./public/", import.meta.url);
  const hostname = "http://localhost";
  let runner;
  let runtime;

  before(async function () {
    runner = new Runner();
    await runner.setup(outputUrl);
    await runner.runCommand(new URL("../../../../cli/src/bin.js", import.meta.url), {
      args: "build",
    });

    const modules = {};
    for (const file of await fs.readdir(functionsDir, { recursive: true })) {
      if (file.endsWith(".js")) {
        modules[file.split(path.sep).join("/")] = {
          type: "esm",
          contents: await fs.readFile(
            new URL(file.split(path.sep).join("/"), functionsDir),
            "utf8",
          ),
        };
      }
    }
    runtime = new Miniflare({
      workers: [
        {
          config: {
            name: "greenwood",
            compatibilityDate: "2026-10-01",
            compatibilityFlags: ["new_module_registry"],
            manifest: { mainModule: "worker.js", modules },
            env: {
              ASSETS: { type: "assets" },
            },
            assets: {
              directory: fileURLToPath(publicDir),
              hasUserWorker: true,
            },
          },
        },
      ],
    });
    await runtime.ready;
  });

  it("should output Worker modules and URL patterns under the base path for SSR and API routes", async function () {
    const source = await fs.readFile(new URL("./worker.js", functionsDir), "utf8");
    expect(source).to.include('pathname: "/my-app/users"');
    expect(source).to.include('pathname: "/my-app/api/greeting"');
    await fs.access(new URL("./my-app/users/users.route.js", functionsDir));
    await fs.access(new URL("./my-app/api/greeting/greeting.js", functionsDir));
  });

  it("should render query parameters for an SSR route under the base path", async function () {
    const response = await runtime.dispatchFetch(`${hostname}/my-app/users/?id=42`);
    expect(response.status).to.equal(200);
    expect(response.headers.get("content-type")).to.equal("text/html");
    expect(await response.text()).to.include("<h1>User ID: 42</h1>");
  });

  it("should preserve a JSON POST body and response headers for an API route under the base path", async function () {
    const response = await runtime.dispatchFetch(`${hostname}/my-app/api/submit-json`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Greenwood" }),
    });

    expect(await response.json()).to.deep.equal({
      message: "Thank you Greenwood for your submission!",
    });
    expect(response.headers.get("content-type")).to.equal("application/json");
    expect(response.headers.get("x-secret")).to.equal("1234");
  });

  it("should return a JSON greeting for an API route under the base path", async function () {
    const response = await runtime.dispatchFetch(`${hostname}/my-app/api/greeting`);
    expect(response.status).to.equal(200);
    expect(await response.json()).to.deep.equal({ message: "Hello" });
  });

  it("should return the expected JSON response for a nested API route under the base path", async function () {
    const response = await runtime.dispatchFetch(`${hostname}/my-app/api/nested/endpoint`);
    expect(response.status).to.equal(200);
    expect(await response.json()).to.deep.equal({ nested: true });
  });

  it("should return 404 for unmatched API requests under the base path", async function () {
    for (const pathname of ["/my-app/api", "/my-app/api/missing"]) {
      const response = await runtime.dispatchFetch(`${hostname}${pathname}`);

      expect(response.status).to.equal(404);
    }
  });

  // https://github.com/ProjectEvergreen/greenwood/issues/1988
  describe("Route names with URLPattern syntax characters", function () {
    it("should serve an SSR route with a + in its name", async function () {
      const response = await runtime.dispatchFetch(`${hostname}/my-app/languages/c++/`);

      expect(response.status).to.equal(200);
      expect(await response.text()).to.include("<h1>C++</h1>");
    });

    it("should serve an API route with parentheses in its name only at its literal path", async function () {
      const response = await runtime.dispatchFetch(`${hostname}/my-app/api/reports/q3(final)`);
      const unmatched = await runtime.dispatchFetch(`${hostname}/my-app/api/reports/q3final`);

      expect(response.status).to.equal(200);
      expect(await response.json()).to.deep.equal({ report: "q3-final" });
      expect(unmatched.status).to.equal(404);
    });
  });

  // https://github.com/ProjectEvergreen/greenwood/issues/1908
  describe("Static assets under the base path", function () {
    it("should serve the home page from the assets binding under the base path", async function () {
      for (const pathname of ["/my-app", "/my-app/"]) {
        const response = await runtime.dispatchFetch(`${hostname}${pathname}`);

        expect(response.status).to.equal(200);
        expect(response.headers.get("content-type")).to.include("text/html");
        expect(await response.text()).to.include("<h1>Static home page</h1>");
      }
    });

    it("should serve a nested static page from the assets binding under the base path", async function () {
      const response = await runtime.dispatchFetch(`${hostname}/my-app/docs/install/`);

      expect(response.status).to.equal(200);
      expect(response.headers.get("content-type")).to.include("text/html");
      expect(await response.text()).to.include("<h1>Install guide</h1>");
    });

    it("should serve a bundled stylesheet from the assets binding under the base path", async function () {
      const dom = new JSDOM(await fs.readFile(new URL("./index.html", publicDir), "utf-8"));
      const href = dom.window.document.querySelector('link[rel="stylesheet"]').getAttribute("href");

      expect(href).to.match(/^\/my-app\/styles\/main\.[^/]+\.css$/);

      const response = await runtime.dispatchFetch(`${hostname}${href}`);

      expect(response.status).to.equal(200);
      expect(response.headers.get("content-type")).to.include("text/css");
      expect(await response.text()).to.include("color:green");
    });

    it("should redirect a nested static page without a trailing slash to the base path URL with one", async function () {
      const response = await runtime.dispatchFetch(`${hostname}/my-app/docs/install`, {
        redirect: "manual",
      });

      expect(response.status).to.equal(307);
      expect(response.headers.get("location")).to.equal("/my-app/docs/install/");
    });

    it("should keep the base path in redirects for index.html requests from the assets binding", async function () {
      const response = await runtime.dispatchFetch(`${hostname}/my-app/docs/install/index.html`, {
        redirect: "manual",
      });

      expect(response.status).to.equal(307);
      expect(response.headers.get("location")).to.equal("/my-app/docs/install/");
    });
  });

  it("should exclude server bundles from static uploads while retaining local output for SSR and API routes", async function () {
    const assetsIgnore = await fs.readFile(new URL("./.assetsignore", publicDir), "utf-8");
    const exclusions = assetsIgnore.split("\n").filter((line) => line.startsWith("/"));

    expect(exclusions.length).to.be.greaterThan(0);
    expect(exclusions.some((file) => file.includes(".route.chunk."))).to.equal(true);
    expect(exclusions.some((file) => file.includes("submit-json"))).to.equal(true);

    for (const file of exclusions) {
      await fs.access(new URL(`.${file}`, publicDir));
    }

    expect(assetsIgnore).to.not.contain("/index.html");
  });

  after(async function () {
    await runtime?.dispose();
    await runner.teardown([new URL("functions", outputUrl), ...getOutputTeardownFiles(outputUrl)]);
  });
});
