/*
 * Use Case
 * Run Greenwood build command with GraphQL calls to get data about the projects graph using MenuQuery, simulating
 * a site navigation based on top level page routes.  Also uses LitElement.
 *
 * Needs prerender to be true to get SSR and client side GQL fetching.
 *
 * User Result
 * Should generate a Greenwood build that dynamically serializes data from the graph from the header.
 *
 * User Command
 * greenwood build
 *
 * Default Config (+ plugin-graphql)
 *
 * Custom Workspace
 * src/
 *   components/
 *     header.js
 *   pages/
 *     about.md
 *     contact.md
 *     index.md
 *   layouts/
 *     page.html
 */
import { expect } from "chai";
import fs from "node:fs";
import { glob } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("Build Greenwood With: ", async function () {
  const LABEL = "CollectionQuery from GraphQL";
  const apolloStateRegex = /globalThis.__APOLLO_STATE__ = true/;
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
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

    runSmokeTest(["public"], LABEL);

    describe("Home Page navigation w/ CollectionQuery for <app-header> navigation", function () {
      let dom;

      before(async function () {
        dom = await JSDOM.fromFile(fileURLToPath(new URL("index.html", this.context.publicDir)));
      });

      it("should have one globalThis.__APOLLO_STATE__ <script> with (approximated) expected state", function () {
        const scriptTags = dom.window.document.querySelectorAll("head script");
        const apolloScriptTags = Array.prototype.slice.call(scriptTags).filter((script) => {
          return script.getAttribute("data-state") === "apollo";
        });
        const innerHTML = apolloScriptTags[0].innerHTML;

        expect(apolloScriptTags.length).to.equal(1);
        expect(innerHTML).to.match(apolloStateRegex);
      });

      it("should output a single (partial) *-cache.json file, one per each query made", async function () {
        expect(
          await Array.fromAsync(glob("*-cache.json", { cwd: this.context.publicDir })),
        ).to.have.lengthOf(1);
      });

      it("should output a (partial) *-cache.json files, one per each query made, that are all defined", async function () {
        const cacheFiles = await Array.fromAsync(
          glob("*-cache.json", { cwd: this.context.publicDir }),
        );

        cacheFiles.forEach((file) => {
          const cache = JSON.parse(fs.readFileSync(new URL(file, this.context.publicDir), "utf-8"));

          expect(cache).to.not.be.undefined;
        });
      });

      it("should have a <header> in the <body>", function () {
        const headers = dom.window.document.querySelectorAll("body header");

        expect(headers.length).to.be.equal(1);
      });

      it("should have a expected navigation output in the <header> based on pages with collection: navigation frontmatter", function () {
        const listItems = dom.window.document.querySelectorAll("body header ul li");
        const link1 = listItems[0].querySelector("a");
        const link2 = listItems[1].querySelector("a");

        expect(listItems.length).to.be.equal(2);

        expect(link1.href.replace("file://", "").replace(/\/[A-Z]:/, "")).to.be.equal("/about/");
        expect(link1.title).to.be.equal("Click to visit the About page");
        expect(link1.innerHTML).to.contain("About");

        expect(link2.href.replace("file://", "").replace(/\/[A-Z]:/, "")).to.be.equal("/contact/");
        expect(link2.title).to.be.equal("Click to visit the Contact page");
        expect(link2.innerHTML).to.contain("Contact");
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
