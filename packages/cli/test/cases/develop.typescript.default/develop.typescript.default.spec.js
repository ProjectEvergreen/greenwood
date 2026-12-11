/*
 * Use Case
 * Run Greenwood develop command with no config and TypeScript processing.
 *
 * User Result
 * Should start the development server and render a bare bones Greenwood build and process TypeScript (.ts) files.
 *
 * User Command
 * greenwood develop
 *
 * User Config
 * N / A
 *
 * User Workspace
 * src/
 *   main.ts
 *
 */
import { expect } from "chai";
import { Runner } from "gallinago";
import { parse } from "acorn";
import { startServer, stopServer } from "../../../../../test/server.js";

describe("Develop Greenwood With: ", function () {
  const LABEL = "TypeScript support for resolving .ts files";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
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

    describe("Develop command specific .ts behaviors", function () {
      let response = {};
      let data;

      before(async function () {
        response = await fetch(`${hostname}/main.ts`, {
          headers: {
            Accept: "text/javascript",
          },
        });
        data = await response.text();
      });

      it("should return a 200", function () {
        expect(response.status).to.equal(200);
      });

      it("should return the correct content type", function () {
        expect(response.headers.get("content-type")).to.contain("text/javascript");
      });

      it("should return an ECMAScript module", function () {
        // if it had typescript syntax, acorn would not parse it
        const { body } = parse(data, { ecmaVersion: "latest", sourceType: "module" });
        const statement = body.find((node) => node.type !== "EmptyStatement");

        // skip all the whitespace and comments, and just check the first statement, which should be the const
        expect(statement.type).to.equal("VariableDeclaration");
        expect(statement.kind).to.equal("const");
        expect(statement.declarations[0].id.name).to.equal("user");
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown([new URL(".greenwood", outputUrl)]);
  });
});
