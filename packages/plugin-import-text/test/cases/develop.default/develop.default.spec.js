/*
 * Use Case
 * Run Greenwood develop command with text plugin.
 *
 * User Result
 * Should start the development server and render a bare bones Greenwood build and return CSS file as a string using ESM.
 *
 * User Command
 * greenwood develop
 *
 * User Config
 * import { greenwoodPluginImportText } from '@greenwood/plugin-import-text';
 *
 * {
 *   plugins: [{
 *     greenwoodPluginImportText()
 *   }]
 * }
 *
 * User Workspace
 * src/
 *   main.css
 *   style.css.js
 *
 */
import { expect } from "chai";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";

describe("Develop Greenwood With: ", function () {
  const LABEL = "Import Text plugin for using ESM with arbitrary files as strings";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let hostname;
  let runner;

  before(function () {
    this.context = {
      hostname,
    };
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);

      hostname = await startServer(runner, cliUrl, "develop");
      this.context.hostname = hostname;
    });

    describe("Develop command with text ESM behaviors with CSS", function () {
      let response = {};
      let data;

      before(async function () {
        response = await fetch(`${hostname}/main.css?type=text`);
        data = await response.text();
      });

      it("should return a 200", function () {
        expect(response.status).to.equal(200);
      });

      it("should return the correct content type", function () {
        expect(response.headers.get("content-type")).to.equal("text/javascript");
      });

      // https://github.com/ProjectEvergreen/greenwood/issues/766
      // https://unpkg.com/browse/bootstrap@4.6.1/dist/css/bootstrap.css
      // https://unpkg.com/browse/font-awesome@4.7.0/css/font-awesome.css
      // TODO looks like this use case is "broken" within csstree
      // https://github.com/csstree/csstree/issues/179
      xit("should return an ECMASCript module", function () {
        expect(data.replace("\n", "").replace(/ /g, "").trim()).to.equal(
          "consttext=`*{background-image:url('/assets/background.jpg');font-family:'Arial';}.blockquote-footer::before{content:\"\\\\2014\\\\00A0\";}.fa-chevron-right:before{content:\"\\\\f054\";}`;exportdefaulttext;",
        );
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/pull/747
    // https://unpkg.com/browse/@material/mwc-button@0.22.1/styles.css.js
    describe("Develop command for .css.js files behaviors (CSS in disguise)", function () {
      let response = {};
      let data;

      before(async function () {
        response = await fetch(`${hostname}/styles.css.js`);
        data = await response.text();
      });

      it("should return a 200", function () {
        expect(response.status).to.equal(200);
      });

      it("should return the correct content type", function () {
        expect(response.headers.get("content-type")).to.equal("text/javascript");
      });

      it("should return an ECMASCript module", function () {
        expect(data.replace(/\n/g, "")).to.equal(
          "export const styles = `.mdc-touch-target-wrapper{display:inline}`;",
        );
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown([new URL(".greenwood", outputUrl)]);
  });
});
