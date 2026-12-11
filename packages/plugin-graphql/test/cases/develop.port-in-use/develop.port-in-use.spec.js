/*
 * Use Case
 * Run Greenwood develop with the GraphQL plugin when its default port and the following port are already in use.
 *
 * User Result
 * Should start GraphQL on the next available port and expose that port to browser clients.
 *
 * User Command
 * greenwood develop
 */
import { expect } from "chai";
import net from "node:net";
import { Runner } from "gallinago";

describe("Develop Greenwood With: ", function () {
  const LABEL = "GraphQL Server Port Already In Use";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const preferredPort = 4000;
  let devServerUrl;
  let selectedPort;
  let runner;
  const blockers = [];

  before(function () {
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      for (const port of [preferredPort, preferredPort + 1]) {
        const blocker = net.createServer();

        blockers.push(blocker);

        await new Promise((resolve, reject) => {
          blocker.once("error", reject);
          blocker.listen(port, resolve);
        });
      }

      await runner.setup(outputUrl);

      await new Promise((resolve, reject) => {
        let output = "";

        runner
          .runCommand(cliUrl, {
            args: "develop",
            onStdOut: (message) => {
              // stdout chunks can split startup messages, so wait for a complete CLI-ready line.
              output += message;
              const ready = output.match(
                /Started local development server at (http:\/\/localhost:\d+)\/?\r?\n/,
              );

              if (ready) {
                // Apollo derives the hostname from the bind address, which can be 0.0.0.0 on Deno/Windows.
                // Parse the reported URL instead of assuming localhost.
                const graphql = output.match(/GraphQLServer started at (http:\/\/\S+)\r?\n/);

                if (!graphql) {
                  reject(
                    new Error(`Development server started without a GraphQL endpoint:\n${output}`),
                  );
                  return;
                }

                devServerUrl = ready[1];
                selectedPort = Number(new URL(graphql[1]).port);
                resolve();
              }
            },
          })
          .then(
            () => reject(new Error(`Develop command exited before server readiness:\n${output}`)),
            reject,
          );
      });
    });

    it("should skip both occupied GraphQL ports", function () {
      expect(blockers.every((blocker) => blocker.listening)).to.equal(true);
      expect(selectedPort).to.be.greaterThan(preferredPort + 1);
    });

    it("should expose the selected port to browser clients", async function () {
      const response = await fetch(devServerUrl);
      const body = await response.text();

      expect(response.status).to.equal(200);
      expect(body).to.contain(`globalThis.__GWD_GRAPHQL_PORT__ = ${selectedPort}`);
    });

    it("should serve GraphQL queries from the next available port", async function () {
      const response = await fetch(`http://localhost:${selectedPort}/graphql`, {
        method: "POST",
        body: JSON.stringify({
          operationName: null,
          variables: {},
          query: "{ graph { route } }",
        }),
        headers: {
          "content-type": "application/json",
        },
      });
      const data = await response.json();

      expect(response.status).to.equal(200);
      expect(data.errors).to.be.undefined;
      expect(data.data.graph).to.deep.equal([{ route: "/" }]);
    });
  });

  after(async function () {
    if (runner.childProcess?.exitCode === null && runner.childProcess?.signalCode === null) {
      await runner.stopCommand();
    }
    for (const blocker of blockers) {
      if (blocker.listening) {
        await new Promise((resolve) => blocker.close(resolve));
      }
    }
    await runner.teardown([new URL(".greenwood", outputUrl)]);
  });
});
