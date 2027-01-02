/*
 * Use Case
 * Run Greenwood build command with JSX based Signals reactivity.
 *
 * User Result
 * Should start the development server and render a bare bones Greenwood build.
 *
 * User Command
 * greenwood develop
 *
 * User Config
 * import { greenwoodPluginImportJsx } from '@greenwood/plugin-import-jsx';
 *
 * {
 *   prerender: true,
 *   plugins: [{
 *     greenwoodPluginImportJsx({
 *       inferredObservability: true
 *     })
 *   }]
 * }
 *
 * User Workspace
 * src/
 *   components/
 *     counter.jsx
 *   pages/
 *     about.jsx
 *     index.html
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { JSDOM } from "jsdom";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("Build Greenwood With: ", function () {
  const LABEL = "JSX based Signals Reactivity and prerendering";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let runner;

  before(function () {
    this.context = {
      publicDir: new URL("public/", outputUrl),
    };
    runner = new Runner({ forwardParentArgs: true });
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: "build" });
    });

    runSmokeTest(["public"], LABEL);

    describe("Build command with plugins setup for Signals and effects in the output HTML", function () {
      let dom;

      before(async function () {
        dom = await JSDOM.fromFile(fileURLToPath(new URL("index.html", this.context.publicDir)));
      });

      it("should not contain an import map for Signals polyfill and WCC effect.js", function (done) {
        const importMapTags = dom.window.document.querySelectorAll(
          'head > script[type="importmap"]',
        );

        expect(importMapTags.length).to.equal(0);

        done();
      });

      it("should contain a script tag for exposing Signal globally", function (done) {
        const scriptModuleTags = dom.window.document.querySelectorAll(
          'head > script[type="module"]',
        );
        const contents = scriptModuleTags[0].textContent;

        expect(contents).to.include(`import{S as i}from"/index`);
        expect(contents).to.include("globalThis.Signal=i;");

        done();
      });
    });

    describe("Build command when transforming TSX files that is based on signals", function () {
      let scripts;
      let dom;

      before(async function () {
        dom = await JSDOM.fromFile(fileURLToPath(new URL("index.html", this.context.publicDir)));
        scripts = await Array.fromAsync(
          fs.glob("counter.*.js", { cwd: new URL("./public/", import.meta.url) }),
        );
      });

      it("should transform the file with the expected usage of signals", async function () {
        const contents = await fs.readFile(
          new URL(`./public/${scripts[0]}`, import.meta.url),
          "utf-8",
        );

        expect(scripts.length).to.equal(1);
        expect(contents.indexOf("const n=new t.subtle.Watcher(") >= 0).to.equal(true);
      });

      it("should render the expected content in the html", async function () {
        const counter = dom.window.document.querySelectorAll(
          'wcc-counter template[shadowrootmode="open"]',
        );
        const counterContentsDom = new JSDOM(counter[0].innerHTML);
        const countText = counterContentsDom.window.document
          .querySelectorAll("span.even")[0]
          .textContent.trim();
        const isLargeText = counterContentsDom.window.document
          .querySelectorAll("p")[0]
          .textContent.trim();

        expect(countText).to.equal("The count is 0 (even)");
        expect(isLargeText).to.equal("(Keep Going...)");
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1831
    describe("A static SSR page with a shadow component and inferred observability", function () {
      let dom;

      before(async function () {
        dom = await JSDOM.fromFile(
          fileURLToPath(new URL("welcome/index.html", this.context.publicDir)),
        );
      });

      it("should render the component shadow root only once during prerendering", function () {
        const greetings = dom.window.document.querySelectorAll("wcc-greeting");
        const shadowRoots = greetings[0].querySelectorAll('template[shadowrootmode="open"]');

        expect(greetings.length).to.equal(1);
        expect(shadowRoots.length).to.equal(1);
        expect(shadowRoots[0].content.querySelector("p").textContent).to.equal("Hello from SSR");
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1814
    describe("An SSR page that should emit the Signals setup script when using inferred observability", function () {
      let dom;

      before(async function () {
        const { handler } = await import(new URL("./public/about.route.js", import.meta.url));
        const response = await handler(new Request("http://localhost:8080/about/"));

        dom = new JSDOM(await response.text());
      });

      it("should have the expected dynamic page content", function () {
        const heading = dom.window.document.querySelector("body h1");

        expect(heading.textContent).to.equal("About Page");
      });

      it("should server-render the counter's initial state and load its client module", function () {
        const { document } = dom.window;
        const shadow = document.querySelector('wcc-counter template[shadowrootmode="open"]');

        expect(shadow.content.querySelector("span").textContent.trim()).to.equal(
          "The count is 0 (even)",
        );
        expect(document.querySelector('script[type="module"][src^="/counter."]')).to.exist;
      });

      it("should include the Signal setup script in the page", function () {
        const scripts = Array.from(
          dom.window.document.querySelectorAll('head script[type="module"]'),
        );
        const signalSetupScript = scripts.find((script) =>
          script.textContent.includes("globalThis.Signal"),
        );

        expect(signalSetupScript).to.not.be.undefined;
      });
    });
  });

  after(async function () {
    await runner.teardown([
      new URL("public", outputUrl),
      new URL(".greenwood", outputUrl),
      new URL("node_modules", outputUrl),
    ]);
  });
});
