# Contributing

## Welcome!

We're excited for your interest in Greenwood, and maybe even your contribution!

> 💡 _We encourage all contributors to first read about the project's vision and motivation on our [website](https://www.greenwoodjs.dev/docs/introduction/)._

## Setup

To contribute to the project, you'll want to follow these steps:

1. Clone the repository
1. Install the [Node.js](https://nodejs.org) version in [_.nvmrc_](./.nvmrc). If you use [NVM](https://github.com/nvm-sh/nvm), run `nvm install` and `nvm use`
1. Install [pnpm](https://pnpm.io/installation) using the version pinned in the `packageManager` field of the root [_package.json_](./package.json)
1. Install [Yarn Classic (1.x)](https://classic.yarnpkg.com/) and make sure `yarn` is on your `PATH` for the `@greenwood/init` test that installs a scaffolded project with Yarn
1. Install [Deno](https://deno.com/) `^2.9.3` to run the Deno test suites
1. Run `pnpm install`
1. On Windows, run `pnpm exec puppeteer browsers install chrome`

## Values

To help set expectations for contributing to Greenwood, we would like to share a few of the core values we find meaningful to our project and to open source in general:

- We value human interaction above all else.  We expect human authored content when collaborating in issues, discussions, and PRs
- If you are new to the project, please considering engaging in a [good first issue](https://github.com/ProjectEvergreen/greenwood/issues?q=is%3Aissue%20state%3Aopen%20label%3A%22good%20first%20issue%22)
- Feature requests should come from a clearly defined user-land need that is demonstrable and that is not currently possible through plugins alone. (if you feel otherwise, please open a discussion first)
- When requesting a feature or reporting a bug, always consider the developer experience first, and design or advocate with perspective in mind.  In other words, a compelling case should be made on the merits of the issue itself, without the need for heavy up-front implementation or spec design.  We can all relate to a well designed API, regardless of how it was implemented under the hood.
- Comments in code should be used sparingly, for cases where the "why" is not obvious, like edge cases or runtime specific quirks.  Excessive / obvious commenting is not valuable and will be asked to be removed.

----

On the topic of LLMs...

While we appreciate the value AI can bring to research and exploration, finding bugs, and uncovering security issues, contributions made with AI are still required to follow the principles outlined above.  Even more so when engaging in communications with the team like issues, PRs, or discussions.  We want to be talking to _you_, **not** the agent. LLM generated text is overly verbose and robotic, which adds more burden on the reader.

As LLMs should not "speak" for you, they should not "think" for you either.  Only submit code that you understand and can explain in your own words, which we hope are a lot less than an LLM!  (and feels more natural to read, too)

Use of LLM interactions or use of AI assistants to automate your participation in the project may result in your issues or PRs being denied.

LLM usage for **good first issues** will be rejected, as that defeats the goal of this category of issues.  We want them specifically reserved for new contributors to the project as a way for them to get to learn the codebase and start contributing to open source.

> 💚 _In general, be mindful of your contributions and the volume at which you are engaging with the project.  Time is limited and we want to make sure we can get to everyone's needs in a fair and balanced manner._

## Contributions

Generally we prefer to develop new features in the context of a project or direct use case, working directly within _node_modules_ and validating the value, behavior, or fix first hand.  Since Greenwood runs on [plugins](https://greenwoodjs.dev/docs/reference/plugins-api/) though, a lot can often be achieved by just creating a custom plugin!  Keep this in mind when considering if a feature needs to go in core.  If in doubt, feel free to open a discussion.

> 🗒️ _If changes to `node_modules` are needed, use [**patch-package**](https://www.npmjs.com/package/patch-package) (or similar feature if your package manager supports it) to create a snapshot of those changes and provide that repo and patch for consideration._

### Discussions

We believe good collaboration starts with good communication.  As with most of the open source community, Greenwood is a 100% volunteer project and so we understand the importance of respecting everyone's [time and expectations](https://jason.energy/setting-expectations/) when it comes to contributing and investing in a project.  Although we don't mind issues being opened, unless the issue is clearly actionable and falls in-line with the motivations and trajectory of the project, we would request opening a [Discussion](https://github.com/ProjectEvergreen/greenwood/discussions) first.

We encourage discussions as we believe it is better to hash out technical discussions and proposals ahead of time since writing and reviewing code are very time consuming activities, on both sides.  As maintainers, we want to make sure everyone gets the time they deserve for contributing, and this workflow helps us plan our time and roadmap in advance to best ensure a smooth flow of contributions through the project.

### Issues

We like to reserve issues for features and requests that are more or less "shovel" ready with clear implementation details at hand and a clear definition of "done".  This could include prior discussions with the team or action items coming out of an existing discussion.

Our standard issue template requests the following information to be provided:
1. High Level Overview
1. Code Sample or API Design
1. Links / references for more context

> 👉 _Bugs require clear reproductions with steps, ideally provided as a GitHub repo._

### Pull Requests

Pull requests are the best!  To best help facilitate contributions to the project, we have [**Conventional Commits**](https://www.conventionalcommits.org/) configured for the project to walk you through preparing commits in the format of `<type>(<scope>): #<issue> <summary of change>`, e.g. _bug(cli): #123 fixed bug with the thing_.

Make sure you have run `pnpm run lint`, `pnpm run format` and `pnpm run test` to prepare your commit.

Then, after staging your files with `git add`, you can initiate the commit "wizard" by running:

```sh
$ pnpm run commit
```

The following will be required:
- **type**
- **scope**
- **issue reference** (can technically be empty)

> ⚠️ _**Note**: The breaking change prompt / option is broken in commitlint; [[1](https://github.com/conventional-changelog/commitlint/issues/4191)], [[2](https://github.com/conventional-changelog/commitlint/issues/4100)].  Please call out breaking changes in your PR._

## Testing

Greenwood relies on a large set of test suites that are very behavior / outcome based, in that we prefer to scaffold out a full Greenwood project, including a full configuration file and mock _src/_ directory.  Combined with mocha for testing and [**gallinago**](https://github.com/thescientist13/gallinago) as the CLI runner, we find it to be very intuitive to run Greenwood under test with any combination of configuration or project structure.

### Running Tests

Run the coverage and loader suites from the repository root.

```shell
$ pnpm run test
$ pnpm run test:loaders
```

To run tests in watch mode, use:

```shell
$ pnpm run test:tdd
```

Run the Deno suites with the following commands.

```
$ deno task test:deno
$ deno task test:loaders:deno
```

> _Mocha runs test files in parallel, using `os.availableParallelism()` for the worker count by default. Override the worker count with `pnpm run test --jobs 4`, or run serially with `pnpm run test --no-parallel` when debugging or using `describe.only` / `it.only`. Watch mode runs serially._

Below are some tips to help with running / debugging tests:
- For tests that start a server, follow the [server test setup](#server-tests) below.
- `describe.only` / `it.only`: only runs this block (requires `--no-parallel`)
- `xdescribe` / `xit`: don't run this block
- Uncomment `await runner.teardown()` in a case to see the build output without it getting cleaned up post test run
- Use `new Runner({ enableStdOut: true })` to get debug output from Greenwood when running tests

> 🛑 _**PLEASE DO NOT COMMIT ANY OF THE ABOVE CHANGES THOUGH**_

### Writing Tests

Register any Chai plugins in each spec that uses them. Mocha can run files in different workers, so a spec that uses `rejectedWith` must register `chai-as-promised` itself. See the [missing build output test](./packages/cli/test/cases/serve.default.error/serve.default.error.spec.js) for an example.

Test cases follow a convention starting with the command (e.g. `build`) and the capability and features being tested, like configuration with a particular option (e.g. `port`):

```shell
<command>.<capability>.<feature>-<modifier>.spec.js
```

Examples:
- _build.default.spec.js_ - Would test `greenwood build` with no config and no workspace.
- _build.config.workspace-custom.spec.js_ - Would test `greenwood build` with a config that had a custom `workspace`
- _build.config.workspace-dev-server-port.spec.js_ - Would test `greenwood build` with a config that had a custom `workspace` and `devServer.port` set.

Below is an example test case:

```js
import { expect } from 'chai';
import { JSDOM } from 'jsdom';
import { runSmokeTest } from '../../../../../test/smoke-test.js';
import { getOutputTeardownFiles } from '../../../../../test/utils.js';
import { Runner } from 'gallinago';
import { fileURLToPath } from 'node:url';

describe('Build Greenwood With: ', function() {
  const LABEL = 'Default Greenwood Configuration and Workspace';
  const cliUrl = new URL('../../../src/bin.js', import.meta.url);
  const outputUrl = new URL('./', import.meta.url);
  let runner;

  before(function() {
    this.context = {
      publicDir: new URL('public/', outputUrl)
    };
    runner = new Runner();
  });

  describe(LABEL, function() {

    before(async function() {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: 'build' });
    });

    runSmokeTest(['public', 'index'], LABEL);

    describe('Default output for index.html', function() {
      let dom;

      before(async function() {
        dom = await JSDOM.fromFile(fileURLToPath(new URL('index.html', this.context.publicDir)));
      });

      describe('default <head> section content', function() {
        it('should have a <title> tag in the <head>', function() {
          const title = dom.window.document.querySelector('head title').textContent;

          expect(title).to.be.equal('My App');
        });

        // ...
      });
    });
  });

  after(async function() {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
```

### Server Tests

For `develop` and `serve` tests, use `startServer` and `stopServer` from [test/server.js](./test/server.js). Greenwood selects a fallback port when the configured port is occupied, which can happen when test files run in parallel. `startServer` waits for the startup message and returns the actual server origin, including its selected port. Use that origin for requests instead of assuming a default port or waiting for a startup message containing a specific port.

```js
import { expect } from 'chai';
import { Runner } from 'gallinago';
import { startServer, stopServer } from '../../../../../test/server.js';
import { getOutputTeardownFiles } from '../../../../../test/utils.js';

describe('Develop Greenwood With: Default Configuration', function() {
  const cliUrl = new URL('../../../src/bin.js', import.meta.url);
  const outputUrl = new URL('./', import.meta.url);
  const runner = new Runner();
  let origin;

  before(async function() {
    await runner.setup(outputUrl);
    origin = await startServer(runner, cliUrl, 'develop');
  });

  it('should serve the index page', async function() {
    const response = await fetch(`${origin}/`);

    expect(response.status).to.equal(200);
  });

  after(async function() {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
```

For `serve` tests, run `await runner.runCommand(cliUrl, { args: 'build' })` first, then call `startServer(runner, cliUrl, 'serve')`. The returned origin does not include `basePath`; append the configured base path when constructing request URLs. If using `runSmokeTest`, assign the returned origin to `this.context.hostname` in the setup hook before the smoke tests run.

Always stop the server **before** tearing down its output so it releases its files before cleanup. Give each integration spec its own fixture directory to keep setup, build output, and teardown isolated from other test files.

Dedicated port-fallback tests can use `occupyPort`, also exported by _test/server.js_, to deliberately reserve a port. `await occupyPort()` reserves an OS-assigned port; read it with `blocker.address().port` and pass that port to the fixture's configuration. Use `await occupyPort(4000)` when testing a specific default port. Keep the blocker open while Greenwood starts, then close it with `await new Promise((resolve) => blocker.close(resolve))` during cleanup. Restore any environment variables used to configure the fixture after the test.

#### Build-time active content

When checking the port embedded in `script#data-client-options`, use `getActiveContentPort` from [test/server.js](./test/server.js). The build-time active-content server uses `devServer.port`, which can differ from the port returned by `startServer` for `serve`. Greenwood writes a warning to stderr only when it selects a fallback port. Collect all chunks before calling the helper so a split warning is parsed correctly.

```js
import { expect } from 'chai';
import { Runner } from 'gallinago';
import { JSDOM } from 'jsdom';
import { fileURLToPath } from 'node:url';
import { getActiveContentPort } from '../../../../../test/server.js';
import { getOutputTeardownFiles } from '../../../../../test/utils.js';

describe('Build with prerendered active content', function() {
  const cliUrl = new URL('../../../src/bin.js', import.meta.url);
  const outputUrl = new URL('./', import.meta.url);
  const runner = new Runner();
  let stderr = '';

  before(async function() {
    await runner.setup(outputUrl);
    await runner.runCommand(cliUrl, {
      args: 'build',
      onStdErr: (chunk) => {
        stderr += chunk;
      },
    });
  });

  it('should embed the selected active-content port in the page', async function() {
    const indexUrl = new URL('public/index.html', outputUrl);
    const dom = await JSDOM.fromFile(fileURLToPath(indexUrl));
    const options = dom.window.document.querySelector('script#data-client-options');

    expect(options.textContent).to.contain(`PORT:${getActiveContentPort(stderr)},`);
  });

  after(async function() {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
```

The helper returns the fallback port if reported, otherwise the preferred port. It defaults to `1984`, as in the [prerender collections test](./packages/cli/test/cases/build.config.prerender-collections/build.config.prerender-collections.spec.js). For a custom `devServer.port`, pass it as the second argument, as in the [active content serve test](./packages/cli/test/cases/serve.config.active-content/serve.config.active-content.spec.js).

### Custom Loaders

Test cases that exercise custom loaders for SSR and pre-rendering use cases will need to do a couple of things:

1. Prefix the test case directory and spec file with _loaders-_
1. Set `forwardParentArgs: true` in the `Runner` options so child processes inherit the runtime's loader arguments
    ```js
    import { Runner } from 'gallinago';
    let runner;

    before(function() {
      runner = new Runner({ forwardParentArgs: true });
    });

    await runner.runCommand(/* ... */);
    ```
1. Run `pnpm run test:loaders`

### Code Content Testing

In some cases tests may actually check for specific build output contents to confirm certain operations like custom bundling or linking operations within the Greenwood build process worked as expected.  Keep in mind that if you change these contents as part of a test, and then Prettier formatting is run, the results may change and the test cases may fail, so just make sure to double check these contents with formatting applied first.

## Dependency Management

Run `pnpm add` or `pnpm remove` in the package directory, or use `--filter` from the repository root to select a workspace package.

```shell
$ pnpm --filter @greenwood/cli add <package>
$ pnpm --filter @greenwood/cli remove <package>
```

Use `pnpm add -wD <package>` for a development dependency shared at the workspace root. Commit the updated _pnpm-lock.yaml_ alongside the changed _package.json_.

## Types

Greenwood [provides types](https://greenwoodjs.dev/docs/reference/) for a number of its key primitives (configuration, plugins, content as data) as well as its plugins.  It is important to update these as features are developed and iterated upon.

Additionally, Greenwood leverages [exports maps](https://nodejs.org/api/packages.html#exports) as part of its distribution through NPM, which means (generally) every plugin should only have `main` and `exports` defined:

```json
{
  "type": "module",
  "main": "./src/index.js",
  "exports": {
    ".": {
      "types": "./src/types/index.d.ts",
      "import": "./src/index.js"
    }
  }
}
```

Each plugin will also need to have an _index.d.ts_ file that exports types and a module definition for itself, like so:

```ts
// import the most specific plugin type relative to what your plugin uses
import type { Plugin } from "@greenwood/cli";

type SUPPORTED_THING = "A" | "B" | "C";

type FooPluginOptions = {
  bar?: SUPPORTED_THING
};

export type FooPlugin = (options?: FooPluginOptions) => [Plugin];

declare module "@greenwood/plugin-foo" {
  export const greenwoodPluginFoo: FooPlugin;
}
```

## Technical Design

The Greenwood repo is a workspaces based monorepo.  The root level _package.json_ defines the workspaces and shared tooling used throughout the project, like for linting, testing, etc.  The main workspace is the [_packages/_](https://github.com/ProjectEvergreen/greenwood/tree/master/packages) directory, which contains the code for the packages we publish to NPM under the **@greenwood** scope.

> 🗒️ _This guide is mainly intended to walk through the **cli** package; it being the principal package within the project supporting all other packages. See our website for documentation on our [Plugin APIs](https://www.greenwoodjs.dev/docs/reference/plugins-api/)._

### CLI

The CLI is the way users interact with Greenwood, similar to how the [front-controller pattern](https://en.wikipedia.org/wiki/Front_controller) works.  When users run a command like `greenwood build`, they are effectively invoking the file _src/bin.js_ within the `@greenwood/cli` package.

At a high level, this is how a command goes through the CLI:
1. Each documented command a user can run maps to a script in the _commands/_ directory.
1. Each command can invoke any number of lifecycles from the _lifecycles/_ directory.
1. Lifecycles capture specific steps needed to build a site, serve it, generate a content dependency graph, etc.

**Package Structure**

The [structure](https://github.com/ProjectEvergreen/greenwood/tree/master/packages/cli/src) of the CLI package is as follows:

- _bin.js_ - Entry point for the CLI, as defined in the `bin` field of the CLI's _package.json_
- _index.js_ - Standalone function export used to call the CLI with a command
- _commands/_ - Scripts that map to commands exposed by the `greenwood` CLI; `develop`, `build`, `serve`
- _config/_ - Tooling configuration
- _data/_ - Content as data related functionality
- _lib/_ - Shared utilities used by the CLI
- _lifecycles/_ - Scripts that support the various commands exposed by the CLI; starting the dev server, bundling client and server side scripts, prerendering, etc
- _plugins/_ - Greenwood plugins maintained as core by the CLI itself
- _runtimes/_ - Greenwood interop support for various runtime behaviors (Node, Deno, Bun), like managing Worker threads for handling custom import behaviors

## Release Management

Greenwood uses Lerna to version all packages together.  Our [Lerna configuration](./lerna.json) uses pnpm to discover the workspaces listed in [_pnpm-workspace.yaml_](./pnpm-workspace.yaml).  The _www_ workspace gets the same version bump but stays private.

### Prepare and Publish a Release

1. In **Actions → Prepare Release → Run workflow**, select `master` and the version bump.  Run one release at a time.
1. Open the release PR created by GitHub Actions.  If GitHub prompts you to select **Approve workflows to run**, this [allows the workflows to start](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow) and is separate from approving the PR.
1. Have a maintainer check the npm dist-tag and review the full diff.  Only package versions, the version in `lerna.json` and CLI peer ranges should change.  Once the maintainer approves the PR and the required checks pass, **merging into `master` authorizes publication.**
1. Check the **Publish** run in Actions.  It validates the merged changes, tags the merged commit, publishes missing versions via Lerna and verifies the public packages and their npm dist-tags.

| Bump | Example | npm dist-tag |
| --- | --- | --- |
| `preminor` | `0.35.2` → `0.36.0-alpha.0` | `alpha` |
| `prerelease` | `0.36.0-alpha.0` → `0.36.0-alpha.1` | `alpha` |
| `minor` | `0.36.0-alpha.1` → `0.36.0` | `latest` |
| `patch` | `0.36.0` → `0.36.1` | `latest` |
| `major` | `0.36.1` → `1.0.0` | `latest` |

[Prepare Release](./.github/workflows/prepare-release.yml) runs Lerna's fixed version bump.  The root `version` hook sets each plugin's `@greenwood/cli` peer to the current alpha (e.g. `^0.36.0-alpha.1`) or the stable minor floor (e.g. `^0.36.0` for `0.36.1`).  Development dependencies stay on `workspace:*`.

CI skips testing on PRs opened by `github-actions[bot]` from this repository's `release/v*` branches into `master` because the initializer's installation tests need a published CLI.  The [Node CI](./.github/workflows/ci.yml) and [Deno CI](./.github/workflows/ci-deno.yml) checks still run and pass when the test matrices are skipped.  Prepare Release validates the changes before opening the PR.  Publish checks the merged changes again before tagging or publishing.  Keep unrelated edits in separate PRs so they get full CI coverage.

### Adding a New Package

Use [npm staged publishing](https://docs.npmjs.com/staged-publishing/) once to register a new `@greenwood` package.  npm creates a public `0.0.0-stage` placeholder and keeps the staged code private.  The next automated Greenwood release publishes the first version containing the package's code.

1. Add the package under _packages/_ in a regular PR.  Match the version in [`lerna.json`](./lerna.json), set `publishConfig.access` to `public` and include the updated lockfile.  For plugins, use the CLI peer range described [above](#prepare-and-publish-a-release) and `workspace:*` for the CLI development dependency.
1. After the PR merges, check out `master` **before the release version bump**.  A maintainer with npm publish access and 2FA enabled should sign in locally using npm 11.15.0 or newer.  From the new package's directory, run the following command for an alpha version (use `--tag latest` for a stable version).

   ```sh
   npm stage publish --access public --tag alpha
   ```

1. **Leave the staged version unapproved.**  For example, stage `0.36.0-alpha.0` if the release PR will bump to `0.36.0-alpha.1`.  [npm reserves the staged version](https://docs.npmjs.com/cli/v11/commands/npm-stage/), so staging the release PR's version would block Lerna from publishing it.
1. When the next release PR is ready to merge, configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) for the new package.  Select GitHub Actions, repository `ProjectEvergreen/greenwood`, workflow filename `publish.yml` and environment `npm`.  Allow direct publishing.
1. Immediately after saving the configuration, open **Staged Packages** on npmjs.com and **reject the staged version**.  Verify that the public placeholder still exists by running the following command with the new package's name.

   ```sh
   npm view @greenwood/plugin-example@0.0.0-stage version
   ```

1. Once the command returns `0.0.0-stage`, merge the release PR and confirm **Publish** verifies the new version and dist-tag.  The first automated publish must succeed **within 48 hours of configuring trusted publishing**.

> _If **Publish** stopped with a 404, confirm the package name is correct and the package is missing from npm.  Stage the package from the commit on `master` immediately before the release PR merged.  Configure trusted publishing, immediately reject the staged version and verify the placeholder as described above.  Then [re-run all jobs on the original Publish run](#recovering-a-release)._

### Retiring a Package

[Deprecate the package on npm](https://docs.npmjs.com/deprecating-and-undeprecating-packages-or-package-versions/) so existing projects can still install published versions.  Do not unpublish them.

1. Wait for the package's final release to finish.  If there's a replacement, confirm it's available in a stable release.
1. Prepare a regular PR to remove the package directory under _packages/_ and its workspace references.  Run `pnpm install` from the repo root and include the updated lockfile.  **Leave the PR open** until the npm steps below are complete.
1. Have a maintainer with npm access and 2FA enabled [deprecate all versions](https://docs.npmjs.com/cli/v11/commands/npm-deprecate/) locally.  Substitute the package name and a message explaining what users should do next.

   ```sh
   npm deprecate @greenwood/plugin-example "This package is retired. Use @greenwood/plugin-replacement instead."
   npm view @greenwood/plugin-example deprecated
   ```

1. Confirm the second command returns the deprecation message.
1. On npmjs.com, open the retired package's **Settings → Trusted publishing** and remove its `publish.yml` connection.  Keep the package under the `@greenwood` scope with its existing 2FA restrictions.
1. Merge the removal PR **before running Prepare Release again**.  The [release scripts](./scripts/release/manifests.ts) discover packages from `packages/*/package.json`, so npm deprecation alone won't exclude the package.
1. Confirm the next release PR excludes the retired package.

### Recovering a Release

If preparation fails, check the workflow logs before retrying.  If publishing fails partway through, fix the cause and **re-run all jobs on the original [Publish](./.github/workflows/publish.yml) run**.  The tag must still point to the same commit.  `lerna publish from-package` skips versions already published.  If verification reports an incorrect dist-tag, check npm before retrying as skipping a version also leaves its tags unchanged.

### Local Checks

To inspect the files each public package would ship, run `pnpm --filter '@greenwood/*' pack --dry-run` from the root of the repo.
