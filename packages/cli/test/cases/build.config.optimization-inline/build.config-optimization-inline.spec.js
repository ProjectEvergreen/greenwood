/*
 * Use Case
 * Run Greenwood build command with inline setting for optimization
 *
 * User Result
 * Should generate a Greenwood build that inlines all JS and CSS <script> and <link> tags.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * {
 *   optimization: 'inline'
 * }
 *
 * Custom Workspace
 * src/
 *   components/
 *     foobar.js
 *     header.js
 *   layouts/
 *     app.html
 *   pages/
 *     index.html
 *   styles/
 *     color.css
 *     theme.css
 */
import { expect } from "chai";
import { glob } from "node:fs/promises";
import fs from "node:fs";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("Build Greenwood With: ", function () {
  const LABEL = "Inline Optimization Configuration";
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

    describe("Output for JavaScript / CSS tags and files", function () {
      let dom;

      before(async function () {
        dom = await JSDOM.fromFile(fileURLToPath(new URL("index.html", this.context.publicDir)));
      });

      it("should contain no link <tags> in the <head> tag", function () {
        const linkTags = dom.window.document.querySelectorAll("head link");

        expect(linkTags.length).to.be.equal(0);
      });

      describe("<script> tags and files", function () {
        it("should contain the expected number of <script> tags in the <head>", function () {
          const allScriptTags = Array.from(
            dom.window.document.querySelectorAll('head script[type="module"]'),
          ).filter((tag) => !tag.getAttribute("data-gwd"));

          expect(allScriptTags.length).to.be.equal(4);
        });

        it("should contain no <script> tags in the <head> with a src", function () {
          const allSrcScriptTags = dom.window.document.querySelectorAll("head script[src]");

          expect(allSrcScriptTags.length).to.be.equal(0);
        });

        it("should contain no Javascript files in the output directory", async function () {
          const jsFiles = await Array.fromAsync(
            glob("**/**/*.js", { cwd: this.context.publicDir }),
          );

          expect(jsFiles).to.have.lengthOf(0);
        });
      });

      // assume the first tag is for the header
      describe("Header", function () {
        it('should contain one <script> tag with the expected JS content inlined of type="module" for the header', function () {
          const scriptTag = Array.from(
            dom.window.document.querySelectorAll('head script[type="module"]'),
          ).filter((tag) => !tag.getAttribute("data-gwd"))[0];

          expect(scriptTag.type).to.be.equal("module");
          expect(scriptTag.textContent).to.contain(
            'class e extends HTMLElement{constructor(){super(),this.root=this.attachShadow({mode:"open"}),this.root.innerHTML="\\n      <header>This is the header component.</header>\\n    "}}customElements.define("app-header",e);',
          );
        });
      });

      // assume the second tag is for FooBar
      // https://github.com/ProjectEvergreen/greenwood/issues/656
      describe("Foobar", function () {
        it('should contain one <script> tag with the expected JS content inlined of type="module" for FooBar', function () {
          const scriptTag = Array.from(
            dom.window.document.querySelectorAll('head script[type="module"]'),
          ).filter((tag) => !tag.getAttribute("data-gwd"))[1];

          expect(scriptTag.textContent).to.contain(
            "class t extends HTMLElement{constructor(){super(),this.list=[]}find(t){this.list.findIndex(e=>new RegExp(`^${t}$`).test(e.route))}}export{t as Foobar};",
          );
        });
      });

      // assume the third tag is for Baz
      // https://github.com/ProjectEvergreen/greenwood/issues/656
      describe("Baz", function () {
        it('should contain one <script> tag with the expected JS content for the already inlined of type="module" for Baz', function () {
          const scriptTag = Array.from(
            dom.window.document.querySelectorAll('head script[type="module"]'),
          ).filter((tag) => !tag.getAttribute("data-gwd"))[2];

          expect(scriptTag.type).to.be.equal("module");
          expect(scriptTag.textContent).to.contain(
            "class t extends HTMLElement{constructor(){super(),this.list=[]}find(t){this.list.findIndex(e=>new RegExp(`^${t}$`).test(e.route))}}export{t as Baz};",
          );
        });
      });

      it("should preserve markup-looking strings and replacement tokens in optimized inline JavaScript", function () {
        const script = dom.window.document.querySelector("#raw-html-payload").textContent;
        expect(script).to.contain(
          "<head>costs $& $$ $1 $` and <output for='content'></output></head>",
        );
        expect(script).to.match(/^globalThis\.__HTML_PAYLOAD__=/);
      });

      // https://github.com/ProjectEvergreen/greenwood/issues/714
      describe("Source maps for inlined scripts on a nested page", function () {
        let nested;

        before(async function () {
          nested = await JSDOM.fromFile(
            fileURLToPath(new URL("blog/index.html", this.context.publicDir)),
          );
        });

        async function getSourcesContent(publicDir, code) {
          const script = Array.from(nested.window.document.querySelectorAll("head script")).find(
            (tag) => tag.textContent.includes(code),
          );
          const url = script.textContent.match(/\/\/# sourceMappingURL=(\S+)\s*$/)[1];
          const { pathname } = new URL(url, "http://localhost/blog/");
          const map = JSON.parse(
            await fs.promises.readFile(new URL(`.${pathname}`, publicDir), "utf-8"),
          );

          return map.sourcesContent.join("");
        }

        it("should not contain any <script> tags with a src", function () {
          expect(nested.window.document.querySelectorAll("head script[src]").length).to.equal(0);
        });

        it("should have a valid source map for the inlined external script", async function () {
          const sources = await getSourcesContent(this.context.publicDir, "app-header");

          expect(sources).to.contain("class HeaderComponent");
        });

        it("should have a valid source map for the original inline script", async function () {
          const sources = await getSourcesContent(this.context.publicDir, "nested page");

          expect(sources).to.contain('console.log("nested page")');
        });
      });

      describe("<link> tags as <style> tags and file output", function () {
        it("should contain no CSS files in the output directory", async function () {
          const cssFiles = await Array.fromAsync(
            glob("**/**/*.css", { cwd: this.context.publicDir }),
          );

          expect(cssFiles).to.have.lengthOf(0);
        });

        it("should contain two <style> tags with the expected CSS content inlined for theme.css and pages.css", function () {
          const styleTags = dom.window.document.querySelectorAll("head style");

          expect(styleTags.length).to.be.equal(2);
        });

        it("should contain the expected CSS content inlined for theme.css", function () {
          const styleTags = dom.window.document.querySelectorAll("head style");

          expect(styleTags[0].textContent).to.contain(
            "*{margin:0;padding:0;font-family:'Comic Sans',sans-serif;}",
          );
        });

        it("should contain the expected CSS content inlined for page.css", function () {
          const styleTags = dom.window.document.querySelectorAll("head style");

          expect(styleTags[1].textContent).to.contain("body{color:red}");
          expect(styleTags[1].textContent).to.contain("[data-price='costs $& $$ $1']");
        });
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
