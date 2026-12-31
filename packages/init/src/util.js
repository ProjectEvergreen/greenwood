import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

function copyTemplate(templateDirUrl, outputDirUrl) {
  console.log("copying project files to => ", outputDirUrl.pathname);

  const files = fs.readdirSync(templateDirUrl, { recursive: true });

  files.forEach((file) => {
    const templateFileUrl = new URL(`./${file}`, templateDirUrl);
    const outputFileUrl = new URL(`./${file}`, outputDirUrl);
    const isDir = fs.lstatSync(templateFileUrl).isDirectory();

    if (isDir && !fs.existsSync(outputFileUrl)) {
      fs.mkdirSync(outputFileUrl);
    } else if (!isDir) {
      fs.copyFileSync(templateFileUrl, outputFileUrl);
    }
  });
}

function setupPackageJson(outputDirUrl, { name, version, packageManager }) {
  console.log("setting up package.json...");

  const packageJsonOutputUrl = new URL("./package.json", outputDirUrl);
  const pkgJson = JSON.parse(fs.readFileSync(packageJsonOutputUrl));
  const json = {};

  // setup standard fields
  json.name = name === "." ? path.basename(outputDirUrl.pathname) : name;
  json.version = "0.1.0";
  json.type = "module";
  json.scripts =
    packageManager === "deno" || packageManager === "bun"
      ? Object.fromEntries(
          Object.entries(pkgJson.scripts).map(([name, script]) => {
            if (!script.startsWith("greenwood ")) {
              return [name, script];
            }

            // Override the CLI's Node shebang even when both runtimes are installed.
            if (packageManager === "bun") {
              return [name, `bun --bun ${script}`];
            }

            const command = script.slice("greenwood ".length);
            if (command === "serve") {
              return [name, script];
            }

            // Build needs FFI to load Rollup's native binding during bundling.
            // Dev needs network access for HTTP/live reload, but denies FFI to avoid macOS permission prompts for optional fsevents.
            // Chokidar falls back to polling when the native watcher cannot load.
            // https://docs.deno.com/runtime/reference/permissions/#ffi-foreign-function-interface
            const permissions =
              command === "build"
                ? "--allow-read --allow-sys --allow-env --allow-write --allow-ffi"
                : "--allow-read --allow-sys --allow-env --allow-write --allow-net --deny-ffi";

            return [name, `deno run ${permissions} npm:@greenwood/cli ${command}`];
          }),
        )
      : pkgJson.scripts;

  // add / merge Greenwood dependencies (first)
  json.devDependencies = {
    "@greenwood/cli": `~${version}`,
    // pre-install @rollup/wasm-node for Deno users
    // https://github.com/ProjectEvergreen/greenwood/discussions/1810
    ...(packageManager === "deno" ? { "@rollup/wasm-node": "^4.59.0" } : {}),
    ...(pkgJson.devDependencies ?? {}),
  };

  fs.writeFileSync(packageJsonOutputUrl, JSON.stringify(json, null, 2));
}

function setupGitIgnore(outputDirUrl, { patterns = [] } = {}) {
  console.log("creating a .gitignore file...");

  const ignorePatterns = ["*DS_Store", "*.log", "node_modules/", "public/", ".greenwood/"];
  let contents = "";

  ignorePatterns.concat(patterns).forEach((pattern) => {
    contents = contents.concat(pattern, os.EOL);
  });

  fs.writeFileSync(new URL("./.gitignore", outputDirUrl), contents);
}

function installDependencies(outputDirUrl, packageManager) {
  if (packageManager === "no") {
    return;
  }

  console.log(`installing dependencies using => ${packageManager}...`);

  const isWindows = os.platform() === "win32";
  const nativeRuntime = packageManager === "deno" || packageManager === "bun";
  const options = nativeRuntime ? [] : ["--loglevel", "error"];
  const args = ["install", ...options];
  const spawnOptions = { stdio: "inherit", cwd: outputDirUrl };
  let npmrcContents = "";

  switch (packageManager) {
    case "npm":
      // shouldn't be an issue in later Greenwood releases since we manually bump plugin peer deps manually
      // due to this issue in Lerna - https://github.com/lerna/lerna/issues/955
      // so keeping it just to be safe and provide consistent behavior
      // https://stackoverflow.com/a/66620869/417806
      npmrcContents = npmrcContents.concat("legacy-peer-deps=true", os.EOL);
      break;
    case "pnpm":
      // enable this since in some cases we need plugin dependencies installed "locally" to the project
      // https://pnpm.io/settings#shamefullyhoist
      // https://github.com/ProjectEvergreen/greenwood/tree/master/packages/plugin-renderer-lit#installation
      npmrcContents = npmrcContents.concat("shamefully-hoist=true", os.EOL);
      break;
  }

  if (npmrcContents !== "") {
    fs.writeFileSync(new URL("./.npmrc", outputDirUrl), npmrcContents);
  }

  // Bun and Deno ship Windows executables. Other package managers use cmd shims.
  const windowsCommand = nativeRuntime ? packageManager : `${packageManager}.cmd`;
  const result = isWindows
    ? spawnSync(`${windowsCommand} ${args.join(" ")}`, { ...spawnOptions, shell: true })
    : spawnSync(packageManager, args, spawnOptions);

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`${packageManager} install failed with exit code ${result.status}`);
  }
}

function setupDenoConfig(outputDirUrl) {
  console.log("creating a deno.jsonc file...");

  const denoConfigOutputUrl = new URL("./deno.jsonc", outputDirUrl);
  const packageJsonOutputUrl = new URL("./package.json", outputDirUrl);
  const { dependencies = {}, devDependencies = {} } = JSON.parse(
    fs.readFileSync(packageJsonOutputUrl, "utf-8"),
  );
  const greenwoodPackages = Object.keys({ ...dependencies, ...devDependencies }).filter((name) =>
    name.startsWith("@greenwood/"),
  );
  const denoConfig = {
    preferPackageJson: true,
    // allow users to install Greenwood packages immediately after a release
    minimumDependencyAge: {
      age: "P1D", // per ISO 8601 duration format, 1 day
      exclude: greenwoodPackages.map((name) => `npm:${name}`),
    },
    exclude: [".deno-deploy/", ".greenwood/", "public/"],
  };

  fs.writeFileSync(denoConfigOutputUrl, JSON.stringify(denoConfig, null, 2));
}

export { copyTemplate, installDependencies, setupPackageJson, setupGitIgnore, setupDenoConfig };
