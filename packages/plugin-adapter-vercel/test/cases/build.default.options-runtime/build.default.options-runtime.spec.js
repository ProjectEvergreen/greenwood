/*
 * Use Case
 * Run Greenwood with the Vercel adapter plugin and setting the runtime option.
 *
 * User Result
 * Should generate a static Greenwood build with serverless and edge functions output.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * import { greenwoodPluginAdapterVercel } from '@greenwood/plugin-adapter-vercel';
 *
 * {
 *   plugins: [{
 *     greenwoodPluginAdapterVercel({
 *       runtime: 'nodejs22.x
 *     })
 *   }]
 * }
 *
 * User Workspace
 * package.json
 * src/
 *   pages/
 *     index.js
 */
import { expect } from "chai";
import fs from "node:fs";
import { glob } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { checkResourceExists } from "@greenwood/cli/src/lib/resource-utils.js";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";

describe("Build Greenwood With: ", function () {
  const LABEL = "Vercel Adapter plugin output with runtime option set";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const vercelOutputFolder = new URL("./.vercel/output/", import.meta.url);
  const vercelFunctionsOutputUrl = new URL("./functions/", vercelOutputFolder);
  const hostname = "http://www.example.com";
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

    describe("Default Output", function () {
      let configFile;
      let functionFolders;

      before(async function () {
        configFile = await fs.promises.readFile(
          new URL("./config.json", vercelOutputFolder),
          "utf-8",
        );
        functionFolders = await Array.fromAsync(
          glob("./**/*.func", { cwd: vercelFunctionsOutputUrl }),
        );
      });

      it("should output the expected number of serverless function output folders", function () {
        expect(functionFolders.length).to.be.equal(2);
      });

      it("should output the expected configuration file for the build output", function () {
        expect(configFile).to.be.equal('{"version":3}');
      });

      it("should output the expected package.json for each serverless function", async function () {
        for (const folder of functionFolders) {
          const packageJson = await fs.promises.readFile(
            new URL(`${folder}/package.json`, vercelFunctionsOutputUrl),
            "utf-8",
          );

          expect(packageJson).to.be.equal('{"type":"module"}');
        }
      });

      it("should output the expected .vc-config.json for each serverless function with runtime option honored", async function () {
        for (const folder of functionFolders) {
          const vcConfig = await fs.promises.readFile(
            new URL(`${folder}/.vc-config.json`, vercelFunctionsOutputUrl),
            "utf-8",
          );

          expect(vcConfig).to.be.equal(
            '{"runtime":"nodejs22.x","handler":"index.js","launcherType":"Nodejs","shouldAddHelpers":true}',
          );
        }
      });
    });

    describe("Static directory output", function () {
      it("should return the expected response when the serverless adapter entry point handler is invoked", async function () {
        const publicFiles = await Array.fromAsync(glob("public/**/**", { cwd: outputUrl }));

        for (const file of publicFiles) {
          const buildOutputDestination = new URL(
            file
              .split(String.fromCharCode(92))
              .join("/")
              .replace(/^public(?=\/|$)/, "static"),
            vercelOutputFolder,
          );
          const itExists = await checkResourceExists(buildOutputDestination);

          expect(itExists).to.be.equal(true);
        }
      });
    });

    describe("Index SSR Page adapter", function () {
      it("should return the expected response when the serverless adapter entry point handler is invoked", async function () {
        const handler = (await import(new URL("./index.func/index.js", vercelFunctionsOutputUrl)))
          .default;
        const response = {
          headers: new Headers(),
        };

        await handler(
          {
            url: `${hostname}/`,
            headers: {
              host: hostname,
            },
            method: "GET",
          },
          {
            status: function (code) {
              response.status = code;
            },
            send: function (body) {
              response.body = body;
            },
            setHeader: function (key, value) {
              response.headers.set(key, value);
            },
          },
        );

        const { status, body, headers } = response;
        const dom = new JSDOM(body);
        const headings = dom.window.document.querySelectorAll("body > h1");

        expect(status).to.be.equal(200);
        expect(headers.get("content-type")).to.be.equal("text/html");

        expect(headings.length).to.be.equal(1);
        expect(headings[0].textContent).to.be.equal("Just here causing trouble! :D");
      });
    });
  });

  after(async function () {
    await runner.teardown([new URL(".vercel", outputUrl), ...getOutputTeardownFiles(outputUrl)]);
  });
});
