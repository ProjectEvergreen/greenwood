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
 *       greeting.js
 *       submit-json.js
 *     index.html
 *     users.js
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { Runner } from "gallinago";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";

describe("Build Greenwood With: Cloudflare Adapter and Base Path", function () {
  const outputUrl = new URL("./", import.meta.url);
  const functionsDir = new URL("./functions/", import.meta.url);
  const publicDir = new URL("./public/", import.meta.url);
  const hostname = "https://example.com";
  let runner;
  let worker;

  before(async function () {
    runner = new Runner();
    await runner.setup(outputUrl);
    await runner.runCommand(new URL("../../../../cli/src/bin.js", import.meta.url), {
      args: "build",
    });
    worker = (await import(new URL("./worker.js", functionsDir))).default;
  });

  it("should output Worker modules and URL patterns under the base path for SSR and API routes", async function () {
    const source = await fs.readFile(new URL("./worker.js", functionsDir), "utf8");
    expect(source).to.include('pathname: "/my-app/users"');
    expect(source).to.include('pathname: "/my-app/api/greeting"');
    await fs.access(new URL("./my-app/users/users.route.js", functionsDir));
    await fs.access(new URL("./my-app/api/greeting/greeting.js", functionsDir));
  });

  it("should render query parameters for an SSR route under the base path", async function () {
    const response = await worker.fetch(new Request(`${hostname}/my-app/users/?id=42`));
    expect(response.status).to.equal(200);
    expect(response.headers.get("content-type")).to.equal("text/html");
    expect(await response.text()).to.include("<h1>User ID: 42</h1>");
  });

  it("should preserve a JSON POST body and response headers for an API route under the base path", async function () {
    const response = await worker.fetch(
      new Request(`${hostname}/my-app/api/submit-json`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Greenwood" }),
      }),
    );

    expect(await response.json()).to.deep.equal({
      message: "Thank you Greenwood for your submission!",
    });
    expect(response.headers.get("content-type")).to.equal("application/json");
    expect(response.headers.get("x-secret")).to.equal("1234");
  });

  it("should return a JSON greeting for an API route under the base path", async function () {
    const response = await worker.fetch(new Request(`${hostname}/my-app/api/greeting`));
    expect(response.status).to.equal(200);
    expect(await response.json()).to.deep.equal({ message: "Hello" });
  });

  it("should return the expected JSON response for a nested API route under the base path", async function () {
    const response = await worker.fetch(new Request(`${hostname}/my-app/api/nested/endpoint`));
    expect(response.status).to.equal(200);
    expect(await response.json()).to.deep.equal({ nested: true });
  });

  it("should return 404 for unmatched API requests under the base path", async function () {
    for (const pathname of ["/my-app/api", "/my-app/api/missing"]) {
      const response = await worker.fetch(new Request(`${hostname}${pathname}`));

      expect(response.status).to.equal(404);
    }
  });

  // https://github.com/ProjectEvergreen/greenwood/issues/1908
  describe("Static assets under the base path", function () {
    // looks files up in public/ by exact path and redirects /index.html requests like Cloudflare does
    const env = {
      ASSETS: {
        async fetch(request) {
          const { pathname } = new URL(request.url);

          if (pathname.endsWith("/index.html")) {
            return new Response(null, {
              status: 307,
              headers: { Location: pathname.replace(/index\.html$/, "") },
            });
          }

          const file = new URL(
            `.${pathname.endsWith("/") ? `${pathname}index.html` : pathname}`,
            publicDir,
          );

          try {
            return new Response(await fs.readFile(file, "utf-8"));
          } catch {
            return new Response("Not Found", { status: 404 });
          }
        },
      },
    };

    it("should serve static assets from the assets binding under the base path", async function () {
      for (const pathname of ["/my-app", "/my-app/"]) {
        const response = await worker.fetch(new Request(`${hostname}${pathname}`), env);

        expect(response.status).to.equal(200);
        expect(await response.text()).to.include("<h1>Static home page</h1>");
      }
    });

    it("should keep the base path in redirects from the assets binding", async function () {
      const response = await worker.fetch(new Request(`${hostname}/my-app/index.html`), env);

      expect(response.status).to.equal(307);
      expect(response.headers.get("Location")).to.equal("/my-app/");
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
    await runner.teardown([new URL("functions", outputUrl), ...getOutputTeardownFiles(outputUrl)]);
  });
});
