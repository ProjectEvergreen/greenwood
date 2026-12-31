/*
 * Use Case
 * Run Greenwood serve command with no config for using import attributes with a basic static bundles.
 *
 * User Result
 * Should start the development server and render a bare bones Greenwood build.
 *
 * User Command
 * greenwood serve
 *
 * User Config
 * {}
 *
 * User Workspace
 * src/
 *   components/
 *     card/
 *       asset-927.css
 *       card.css
 *       card.js
 *       card.json
 *   pages/
 *     index.html
 *   styles/
 *     card.css
 *     card-copy.css
 *     theme-$&.css
 * package.json
 */
import { expect } from "chai";
import fs from "node:fs";
import { glob } from "node:fs/promises";
import path from "node:path";
import { Runner } from "gallinago";
import { getOutputTeardownFiles, HASH_REGEX } from "../../../../../test/utils.js";

describe("Build Greenwood With: ", function () {
  const LABEL = "Import Attributes used in static pages";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const hostname = "http://localhost:8080";
  let runner;

  before(function () {
    this.context = {
      hostname,
    };
    runner = new Runner({ forwardParentArgs: true });
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: "build" });
    });

    describe("Custom Element Importing CSS w/ Constructable Stylesheet", function () {
      // Rollup can choose either source name for the two identical red stylesheets.
      const cardFilename = `card(?:-copy)?\\.${HASH_REGEX}\\.css`;
      let scripts;
      let dollarSignStyles;

      before(async function () {
        scripts = await Array.fromAsync(glob("public/card.*.js", { cwd: outputUrl }));
        dollarSignStyles = await Array.fromAsync(
          glob("public/asset-927.*.css", { cwd: outputUrl }),
        );
      });

      it("should reference the emitted global stylesheet without expanding filename replacement tokens", async function () {
        const scriptContents = fs.readFileSync(
          new URL(scripts[0].split(path.sep).join("/"), outputUrl),
          "utf-8",
        );
        const themes = await Array.fromAsync(glob("public/styles/theme-*.css", { cwd: outputUrl }));

        expect(scripts.length).to.equal(1);
        expect(themes.length).to.equal(1);
        expect(path.basename(themes[0])).to.match(new RegExp(`^theme-\\$&\\.${HASH_REGEX}\\.css$`));
        expect(scriptContents).to.contain(`/styles/${path.basename(themes[0])}`);
        expect(scriptContents).to.match(
          new RegExp(
            `import r from"/styles/theme-\\$&\\.${HASH_REGEX}\\.css"with\\{type:"css"\\};`,
          ),
        );
      });

      it("should have the expected import attribute for importing card.css as a Constructable Stylesheet in the card.js bundle", function () {
        const scriptContents = fs.readFileSync(
          new URL(scripts[0].split(path.sep).join("/"), outputUrl),
          "utf-8",
        );

        expect(scripts.length).to.equal(1);
        const cssImport = new RegExp(
          `import [\\w$]+ from"/${cardFilename}"with\\{type:"css"\\};`,
          "g",
        );

        expect(scriptContents.match(cssImport)).to.have.length(3);
      });

      // This filename consistently produces the Rollup reference ID BAdZ7Z$$ across operating systems.
      // https://github.com/ProjectEvergreen/greenwood/issues/1816
      it("should bundle an import attribute whose Rollup reference ID contains two dollar signs", function () {
        const scriptContents = fs.readFileSync(
          new URL(scripts[0].split(path.sep).join("/"), outputUrl),
          "utf-8",
        );

        expect(dollarSignStyles.length).to.equal(1);
        expect(scriptContents).to.contain(`/${path.basename(dollarSignStyles[0])}`);
      });

      it("should have the expected import attribute for importing @spectrum-css/card as a Constructable Stylesheet in the card.js bundle", function () {
        const scriptContents = fs.readFileSync(
          new URL(scripts[0].split(path.sep).join("/"), outputUrl),
          "utf-8",
        );

        expect(scriptContents).to.match(
          /const ([A-Za-z_$][\w$]*)=new CSSStyleSheet;\1\.replaceSync\("\.spectrum-Card\{--spectrum-card-background-color/,
        );
      });

      // https://github.com/ProjectEvergreen/greenwood/issues/1913
      it("should distinguish same-name stylesheets and reuse identical contents", function () {
        const scriptContents = fs.readFileSync(
          new URL(scripts[0].split(path.sep).join("/"), outputUrl),
          "utf-8",
        );
        const imports = Array.from(
          scriptContents.matchAll(new RegExp(`from"/(${cardFilename})"`, "g")),
          (match) => match[1],
        );
        const [red, blue, copy] = imports;

        expect(scriptContents).not.to.contain("ROLLUP_ASSET_URL_");
        expect(imports).to.have.length(3);

        expect(copy).to.equal(red);
        expect(blue).not.to.equal(red);
        expect(fs.readFileSync(new URL(`public/${red}`, outputUrl), "utf-8")).to.equal(
          ":host{color:red}",
        );
        expect(fs.readFileSync(new URL(`public/${blue}`, outputUrl), "utf-8")).to.equal(
          ":host{color:blue}",
        );
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
