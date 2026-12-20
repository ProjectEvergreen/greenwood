/*
 * Use Case
 * Run Greenwood build for a dynamic route whose getStaticPaths returns slugs
 * containing non-ASCII characters, a literal percent sign and a URL delimiter.
 *
 * User Result
 * Should preserve each slug in the output directory name and the rendered page.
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

// https://github.com/ProjectEvergreen/greenwood/issues/1713
// https://github.com/ProjectEvergreen/greenwood/issues/1919
describe("Build Greenwood With: ", function () {
  const LABEL = "Dynamic Route with getStaticPaths returning slugs that require URL encoding";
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

    for (const slug of ["café", "100%", "plain", "c#"]) {
      describe(`A static page generated for the slug "${slug}"`, function () {
        let html;

        before(async function () {
          const pageUrl = new URL(`${encodeURIComponent(slug)}/index.html`, this.context.publicDir);
          html = await fs.readFile(pageUrl, "utf-8");
        });

        it("should generate the page in the literal slug directory", function () {
          expect(html.length).to.be.greaterThan(0);
        });

        it("should render the original slug in the page body", function () {
          const headings = new JSDOM(html).window.document.querySelectorAll("body > h2");

          expect(headings.length).to.equal(1);
          expect(headings[0].textContent).to.equal(slug);
        });

        if (slug === "café") {
          it("should not leak the percent-encoded slug value into the output", function () {
            expect(html).to.not.include("caf%C3%A9");
          });
        }
      });
    }
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
