/*
 * Use Case
 * Run Greenwood with the Deno Deploy adapter and the default serveStatic option.
 *
 * User Result
 * Should generate a dynamic server entrypoint for API and SSR routes, with a
 * static file fallback and a custom base path.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * import { greenwoodPluginAdapterDenoDeploy } from '@greenwood/plugin-adapter-deno-deploy';
 *
 * export default {
 *   basePath: '/my-app',
 *   plugins: [greenwoodPluginAdapterDenoDeploy()]
 * };
 *
 * User Workspace
 * deno.jsonc
 * greenwood.config.ts
 * src/
 *   components/
 *     card.ts
 *   pages/
 *     api/
 *       greeting.ts
 *       nested/
 *         endpoint.ts
 *       product/
 *         [product-id].ts
 *       reports/
 *         q3(final).ts
 *     artists.ts
 *     blog/
 *       first-post.ts
 *       index.ts
 *     event/
 *       title.ts # static export
 *     index.html
 *     languages/
 *       c++.ts
 *     post.ts
 *     stories/
 *       [slug].ts
 *       featured.html
 *       sale.ts # static export
 *     topics/
 *       [topic].ts # getStaticPaths
 *     users.ts # prerendered SSR (remains dynamic)
 *   services/
 *     artists.ts
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Runner } from "gallinago";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";

describe("Build Greenwood With: Deno Deploy adapter and static files", function () {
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

      return {
        status: response.status,
        headers: response.headers,
        body: await response.text(),
      };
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

  it("should emit a dynamic server entrypoint with API, SSR, and static file handling", async function () {
    const server = await fs.readFile(serverUrl, "utf8");

    expect(server).to.include('from "../public/users.route.js"');
    expect(server).to.include('from "../public/artists.route.js"');
    expect(server).to.include('from "../public/blog-index.route.js"');
    expect(server).to.include('from "../public/blog-first-post.route.js"');
    expect(server).to.include('from "../public/post.route.js"');
    expect(server).to.include('from "../public/stories--slug-.route.js"');
    expect(server).not.to.include("event-title.route.js");
    expect(server).not.to.include("topics--topic-.route.js");
    expect(server).to.include('from "../public/api/greeting.js"');
    expect(server).to.include('from "../public/api/product--product-id-.js"');
    expect(server).to.include('from "../public/api/nested-endpoint.js"');
    expect(server).to.include('pathname: "/my-app/users/"');
    expect(server).to.include('pathname: "/my-app/api/greeting"');
    expect(server).to.include('pathname: "/my-app/api/product/:param"');
    expect(server).to.include('pathname: "/my-app/api/nested/endpoint"');
    expect(server).to.include('urlRoot: "my-app"');
    expect(server).to.include("jsr:@std/http@1.1.3/file-server");
    for (const file of [
      "users.route.js",
      "artists.route.js",
      "blog-index.route.js",
      "blog-first-post.route.js",
      "post.route.js",
      "stories--slug-.route.js",
      "api/greeting.js",
      "api/product--product-id-.js",
      "api/nested-endpoint.js",
    ]) {
      await fs.access(new URL(`./public/${file}`, import.meta.url));
    }
    expect(await fs.readFile(new URL("./public/index.html", import.meta.url), "utf8")).to.include(
      "Home",
    );
  });

  it("returns the expected SSR page response", async function () {
    const response = await requestHandler(new Request("http://localhost/my-app/users/"));
    const dom = new JSDOM(await response.text());
    const cards = dom.window.document.querySelectorAll("artist-card");
    const user = "Analog";

    expect(response.status).to.equal(200);
    expect(response.headers.get("content-type")).to.include("text/html");
    expect(dom.window.document.querySelector("h1").textContent).to.equal("Users");
    expect(cards.length).to.equal(1);
    expect(cards[0].getAttribute("title")).to.equal(user);
    expect(
      cards[0].querySelector('template[shadowrootmode="open"]').content.querySelector("h2")
        .textContent,
    ).to.equal(user);
  });

  it("renders a collection of custom elements on an SSR page", async function () {
    const response = await requestHandler(new Request("http://localhost/my-app/artists/"));
    const dom = new JSDOM(await response.text());
    const cards = dom.window.document.querySelectorAll("artist-card");

    expect(response.status).to.equal(200);
    expect(dom.window.document.querySelector("h1").textContent).to.equal("List of Artists: 2");
    expect([...cards].map((card) => card.getAttribute("title"))).to.deep.equal(["Analog", "Fave"]);
    expect(
      cards[1].querySelector('template[shadowrootmode="open"]').content.querySelector("h2")
        .textContent,
    ).to.equal("Fave");
  });

  it("keeps a blog index route separate from a nested post route", async function () {
    const indexResponse = await requestHandler(new Request("http://localhost/my-app/blog/"));
    const postResponse = await requestHandler(
      new Request("http://localhost/my-app/blog/first-post/"),
    );

    expect(indexResponse.status).to.equal(200);
    expect(await indexResponse.text()).to.include("<h1>Blog index</h1>");
    expect(postResponse.status).to.equal(200);
    expect(await postResponse.text()).to.include("<h1>First post</h1>");
  });

  it("passes the request query to an SSR page", async function () {
    const response = await requestHandler(new Request("http://localhost/my-app/post/?id=42"));

    expect(response.status).to.equal(200);
    expect(await response.text()).to.include("<h1>Post ID: 42</h1>");
  });

  it("passes route parameters to a dynamic SSR page", async function () {
    const response = await requestHandler(new Request("http://localhost/my-app/stories/first/"));

    expect(response.status).to.equal(200);
    expect(await response.text()).to.include("<h1>Story: first</h1>");
  });

  it("routes an API request with a custom base path", async function () {
    const response = await requestHandler(new Request("http://localhost/my-app/api/greeting"));

    expect(response.status).to.equal(200);
    expect(await response.json()).to.deep.equal({ message: "Hello" });
  });

  // https://github.com/ProjectEvergreen/greenwood/issues/1955
  it("passes parameters to a dynamic API route with a hyphenated segment name and a custom base path", async function () {
    const response = await requestHandler(new Request("http://localhost/my-app/api/product/42"));

    expect(response.status).to.equal(200);
    expect(await response.json()).to.deep.equal({ id: "42", method: "GET" });
  });

  it("routes a nested API request with a custom base path", async function () {
    const response = await requestHandler(
      new Request("http://localhost/my-app/api/nested/endpoint"),
    );

    expect(response.status).to.equal(200);
    expect(await response.json()).to.deep.equal({ nested: true });
  });

  // https://github.com/ProjectEvergreen/greenwood/issues/1988
  it("serves an SSR page with a + in its name", async function () {
    const response = await requestHandler(new Request("http://localhost/my-app/languages/c++/"));

    expect(response.status).to.equal(200);
    expect(await response.text()).to.include("<h1>C++</h1>");
  });

  // https://github.com/ProjectEvergreen/greenwood/issues/1988
  it("routes an API request with parentheses in the route name only at its literal path", async function () {
    const response = await requestHandler(
      new Request("http://localhost/my-app/api/reports/q3(final)"),
    );
    const unmatched = await requestHandler(
      new Request("http://localhost/my-app/api/reports/q3final"),
    );

    expect(response.status).to.equal(200);
    expect(await response.json()).to.deep.equal({ report: "q3-final" });
    expect(unmatched.status).to.equal(404);
  });

  it("serves built static HTML for an unmatched page route", async function () {
    const { status, headers, body } = await request("/my-app/");

    expect(status).to.equal(200);
    expect(headers.get("content-type")).to.include("text/html");
    expect(body).to.include("<h1>Home</h1>");
  });

  it("serves a static export page from static output", async function () {
    const { status, body } = await request("/my-app/event/title/");

    expect(status).to.equal(200);
    expect(body).to.include("<h1>Static event</h1>");
  });

  it("serves a getStaticPaths page from static output", async function () {
    const { status, body } = await request("/my-app/topics/greenwood/");

    expect(status).to.equal(200);
    expect(body).to.include("<h1>Static topic</h1>");
  });

  // https://github.com/ProjectEvergreen/greenwood/issues/1906
  it("only lists static routes matched by a dynamic route in the server entrypoint", async function () {
    const server = await fs.readFile(serverUrl, "utf8");
    const staticRoutes = JSON.parse(server.match(/const staticRoutes = new Set\((.*)\);/)[1]);

    expect(staticRoutes).to.have.members(["/my-app/stories/featured/", "/my-app/stories/sale/"]);
  });

  it("serves a static HTML page next to a dynamic SSR route", async function () {
    const { status, body } = await request("/my-app/stories/featured/");

    expect(status).to.equal(200);
    expect(body).to.include("<h1>Featured story</h1>");
  });

  it("serves a statically exported page next to a dynamic SSR route", async function () {
    const { status, body } = await request("/my-app/stories/sale/");

    expect(status).to.equal(200);
    expect(body).to.include("<h1>Static sale story</h1>");
  });

  after(async function () {
    await runner.teardown([
      new URL(".deno-deploy", outputUrl),
      ...getOutputTeardownFiles(outputUrl),
    ]);
  });
});
