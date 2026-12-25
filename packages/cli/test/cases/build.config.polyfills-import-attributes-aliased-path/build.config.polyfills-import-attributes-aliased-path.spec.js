/*
 * Use Case
 * Build a linked script with the CSS and JSON import attribute polyfills enabled.
 *
 * User Result
 * The bundled script should use the stylesheet selected by the resource plugin
 * and the JSON file relative to the script's real location.
 *
 * User Command
 * greenwood build
 *
 * User Workspace
 * data.json
 * greenwood.config.js
 * src/
 *   index.html
 *   banner.css
 *   data.json
 *   linked/ -> ../linked/
 *     entry.js
 *     theme.css
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { Runner } from "gallinago";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";

// https://github.com/ProjectEvergreen/greenwood/issues/1973
describe("Build Greenwood With: ", function () {
  const LABEL = "Import attribute polyfills in a linked script";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const linkedUrl = new URL("./src/linked", outputUrl);
  const publicDir = new URL("./public/", outputUrl);
  const runner = new Runner();

  describe(LABEL, function () {
    let code;

    before(async function () {
      await runner.setup(outputUrl);
      await fs.symlink(new URL("./linked", outputUrl), linkedUrl, "junction");
      await runner.runCommand(cliUrl, { args: "build" });

      const files = await Array.fromAsync(fs.glob("entry.*.js", { cwd: publicDir }));
      code = await fs.readFile(new URL(files[0], publicDir), "utf-8");
    });

    it("should let the resource plugin redirect theme.css to banner.css", function () {
      expect(code).to.include('replaceSync("button{color:purple}")');
      expect(code).to.not.include("button{color:green}");
    });

    it("should resolve ../data.json from the real script directory", function () {
      expect(code).to.include("Outside the workspace");
      expect(code).to.not.include("Inside the workspace");
    });
  });

  after(async function () {
    await runner.teardown([...getOutputTeardownFiles(outputUrl), linkedUrl]);
  });
});
