/*
 * Use Case
 * Run Greenwood with the Deno Deploy adapter and static pages next to a dynamic SSR route.
 *
 * User Result
 * Should serve the static pages from static output and send other values to the dynamic SSR route.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * import { greenwoodPluginAdapterDenoDeploy } from '@greenwood/plugin-adapter-deno-deploy';
 *
 * export default {
 *   plugins: [greenwoodPluginAdapterDenoDeploy()]
 * };
 *
 * User Workspace
 * deno.jsonc
 * greenwood.config.ts
 * src/
 *   pages/
 *     index.html
 *     products/
 *       [id].ts
 *       featured.html
 *       sale.ts # static export
 */
import { expect } from "chai";
import { fileURLToPath } from "node:url";
import { Runner } from "gallinago";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";

// https://github.com/ProjectEvergreen/greenwood/issues/1906
describe("Build Greenwood With: Deno Deploy adapter and static pages next to a dynamic route", function () {
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const serverUrl = new URL("./.deno-deploy/server.js", import.meta.url);
  let runner;
  let requestHandler;

  async function request(pathname) {
    const deno = globalThis.Deno;
    const previousDirectory = deno.cwd();

    deno.chdir(fileURLToPath(outputUrl));

    try {
      const response = await requestHandler(new Request(`http://localhost${pathname}`));

      return { status: response.status, body: await response.text() };
    } finally {
      deno.chdir(previousDirectory);
    }
  }

  before(async function () {
    this.context = { publicDir: new URL("public/", outputUrl) };
    runner = new Runner();
    await runner.setup(outputUrl);
    await runner.runCommand(cliUrl, { args: "build" });

    const deno = globalThis.Deno;
    const originalServe = deno.serve;

    // The generated entrypoint calls Deno.serve on import; capture its handler to test responses without opening a listener.
    deno.serve = (handler) => {
      requestHandler = handler;
    };

    try {
      await import(serverUrl.href);
    } finally {
      // restore `Deno.serve` to its original implementation so that other tests can run without error
      deno.serve = originalServe;
    }
  });

  it("serves a static HTML page instead of the dynamic SSR route next to it", async function () {
    const { status, body } = await request("/products/featured/");

    expect(status).to.equal(200);
    expect(body).to.include("<h1>Static featured product</h1>");
  });

  it("serves a static export page instead of the dynamic SSR route next to it", async function () {
    const { status, body } = await request("/products/sale/");

    expect(status).to.equal(200);
    expect(body).to.include("<h1>Static sale product</h1>");
  });

  it("passes other route parameters to the dynamic SSR route", async function () {
    const { status, body } = await request("/products/42/");

    expect(status).to.equal(200);
    expect(body).to.include("<h1>Product: 42</h1>");
  });

  after(async function () {
    await runner.teardown([
      new URL(".deno-deploy", outputUrl),
      ...getOutputTeardownFiles(outputUrl),
    ]);
  });
});
