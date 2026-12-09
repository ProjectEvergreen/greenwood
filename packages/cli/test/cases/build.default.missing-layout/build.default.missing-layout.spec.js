/*
 * Use Case
 * Run Greenwood build command with a page whose frontmatter names a layout that does not exist.
 *
 * User Result
 * Should complete the build, fall back to the default page layout and warn about the missing layout.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * None (Greenwood Default)
 *
 * User Workspace
 * src/
 *   layouts/
 *     blog.html
 *     page.html
 *   pages/
 *     index.html
 *     post.html (layout: blog)
 *     typo.html (layout: blgo)
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

// https://github.com/ProjectEvergreen/greenwood/issues/1889
describe("Build Greenwood With: ", function () {
  const LABEL = "Default Greenwood Configuration and Workspace w/Missing Page Layout";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let runner;
  let stderr = "";

  before(function () {
    this.context = {
      publicDir: new URL("public/", outputUrl),
    };
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, {
        args: "build",
        onStdErr: (chunk) => {
          stderr += chunk;
        },
      });
    });

    runSmokeTest(["public", "index"], LABEL);

    describe("Page with a layout that does not exist", function () {
      let dom;

      before(async function () {
        dom = await JSDOM.fromFile(
          fileURLToPath(new URL("./typo/index.html", this.context.publicDir)),
        );
      });

      it("should warn that the requested layout could not be found", function () {
        expect(stderr).to.contain(
          'Layout warning: layout "blgo" for route /typo/ could not be found and will be ignored.',
        );
      });

      it("should fall back to the default page layout", function () {
        expect(dom.window.document.querySelectorAll("#page-layout h1").length).to.equal(1);
        expect(dom.window.document.querySelector("#page-layout h1").textContent).to.equal(
          "Typo Page",
        );
      });
    });

    describe("Pages with a layout that does exist", function () {
      it("should use the requested layout", async function () {
        const dom = await JSDOM.fromFile(
          fileURLToPath(new URL("./post/index.html", this.context.publicDir)),
        );

        expect(dom.window.document.querySelectorAll("#blog-layout h1").length).to.equal(1);
      });

      it("should only warn about the missing layout", function () {
        expect(stderr.match(/Layout warning:/g)).to.have.lengthOf(1);
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
