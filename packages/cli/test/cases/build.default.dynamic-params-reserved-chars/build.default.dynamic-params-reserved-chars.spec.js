/*
 * Use Case
 * Run Greenwood build command for a dynamic route whose getStaticPaths returns a
 * slug containing a URL delimiter character (#), and whose getBody echoes the slug param back into the page.
 *
 * User Result
 * Should generate a static page for the slug at its literal directory (c#) with the slug param intact,
 * without crashing the build.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * N / A
 *
 * User Workspace
 * src/
 *   pages/
 *     [slug].js
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";

// https://github.com/ProjectEvergreen/greenwood/issues/1919
describe("Build Greenwood With: ", function () {
  const LABEL =
    "Dynamic Route with getStaticPaths returning a slug containing a reserved URL character";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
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

    describe("A static page generated for a plain slug", function () {
      let dom;

      before(async function () {
        const html = await fs.readFile(
          new URL("./public/plain/index.html", import.meta.url),
          "utf-8",
        );
        dom = new JSDOM(html);
      });

      it("should render the slug param in the page body", function () {
        const headings = dom.window.document.querySelectorAll("body > h2");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("plain");
      });
    });

    describe("A static page generated for a slug containing a '#'", function () {
      let dom;
      let html;

      before(async function () {
        // c%23 decodes to a literal "c#" directory on disk
        html = await fs.readFile(new URL("./public/c%23/index.html", import.meta.url), "utf-8");
        dom = new JSDOM(html);
      });

      it("should generate the page at the literal slug directory without crashing the build", function () {
        expect(html.length).to.be.greaterThan(0);
      });

      it("should render the full slug param in the page body", function () {
        const headings = dom.window.document.querySelectorAll("body > h2");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("c#");
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
