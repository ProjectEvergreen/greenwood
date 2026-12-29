import {
  checkResourceExists,
  isResolvedPrefixPath,
  resourcePathToFileUrl,
} from "./resource-utils.js";
import fs from "node:fs/promises";
import { realpathSync } from "node:fs";
import { findPackageJSON } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
import { parseHtml, createHtmlElement, setHtmlText } from "./html-utils.js";
import {
  resolve,
  packageExportsResolve,
  packageImportsResolve,
  resolvePackageTarget,
} from "./vendor/import-meta-resolve.js";

// conditions Greenwood support and the package's  (package.json) determines condition priority
const BROWSER_CONDITIONS = new Set(["browser", "import", "module-sync"]);

// List files within this package, including subdirectories but excluding node_modules and .git.
// Return paths relative to the package root, using forward slashes on every platform.
// Do not include directories in the results or follow symbolic links to directories.
async function listPackageFiles(root, prefix = "./") {
  const files = [];
  const entries = await fs.readdir(root, { withFileTypes: true });

  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const url = new URL(encodeURIComponent(entry.name), root);
    const name = `${prefix}${entry.name}`;

    if (entry.isDirectory()) {
      files.push(...(await listPackageFiles(new URL(`${url.href}/`), `${name}/`)));
    } else if (entry.isFile() || (entry.isSymbolicLink() && (await fs.stat(url)).isFile())) {
      files.push(name);
    }
  }

  return files;
}

// Match file paths against an export target. Only * has special meaning; other characters match literally.
// A * can match text containing slashes, so ./dist/*.js also matches ./dist/unstable/http/Client.js.
// Every * in the target must match the same text: ./dist/*/*.js matches ./dist/foo/foo.js.
// https://nodejs.org/api/packages.html#subpath-patterns
function patternMatcher(target) {
  const parts = target.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${parts[0]}(?<subpath>.+)${parts.slice(1).join("\\k<subpath>")}$`, "s");
}

// Find possible import names from package.json exports and files matching wildcard targets.
// Check each name against all export rules, including exact matches, more specific patterns and null exclusions.
// Return a Map such as "./Cause" -> "./dist/Cause.js". The walker adds the package name and import-map scope.
async function getPackageExports(packageJson, resolvedRoot, diagnostics, dependency) {
  const root = new URL(resolvedRoot);
  const manifest = new URL("package.json", root);
  const exports = packageJson.exports;
  const subpaths =
    exports &&
    typeof exports === "object" &&
    !Array.isArray(exports) &&
    Object.keys(exports).some((key) => key.startsWith("."))
      ? exports
      : { ".": exports };
  const candidates = new Set();
  const entries = new Map();
  let files;

  const report = (subpath, error) => {
    diagnostics.set(
      `${dependency}:${subpath}`,
      `Unable to map export ${dependency}:${subpath}: ${error.message}`,
    );
  };

  // Collect possible import names before deciding which mappings to return.
  // Explicit export keys do not require an existing file. Arrays select the first valid target,
  // even if its file is missing; they do not try another target because a file is missing.
  for (const [subpath, target] of Object.entries(subpaths)) {
    if (!subpath.includes("*")) {
      candidates.add(subpath);
      continue;
    }

    try {
      // Select the target for the supported browser conditions, preserving * for the file search.
      // Passing "*" as the replacement text leaves each * in the selected target unchanged.
      const selected = resolvePackageTarget(
        manifest,
        target,
        "*",
        subpath,
        manifest,
        true,
        false,
        false,
        BROWSER_CONDITIONS,
      );
      if (!selected) continue;
      const relativeTarget = `./${fileURLToPath(selected).slice(fileURLToPath(root).length).replaceAll("\\", "/")}`;

      if (!relativeTarget.includes("*")) {
        report(
          subpath,
          new Error(
            "A wildcard with a fixed target cannot be enumerated; supply explicit imports in an HTML import map.",
          ),
        );
        continue;
      }

      files ??= await listPackageFiles(root);
      const matcher = patternMatcher(relativeTarget);
      for (const file of files) {
        const match = matcher.exec(file);
        if (match) candidates.add(subpath.replace("*", () => match[1]));
      }
    } catch (error) {
      report(subpath, error);
    }
  }

  // Resolve each possible import name against all export rules. Exact keys take precedence
  // over patterns, more specific patterns take precedence over broader ones, and null blocks a match.
  // The order in which files and export keys were collected does not affect these decisions.
  for (const subpath of [...candidates].sort()) {
    try {
      const target = packageExportsResolve(
        manifest,
        subpath,
        { exports: subpaths },
        manifest,
        BROWSER_CONDITIONS,
      );
      entries.set(subpath, `./${target.href.slice(root.href.length)}`);
    } catch (error) {
      if (error.code !== "ERR_PACKAGE_PATH_NOT_EXPORTED") report(subpath, error);
    }
  }

  return entries;
}

// Find possible # import names from a package's own package.json imports and files matching wildcard targets.
// Return a Map such as "#internal/a" -> file URL. The walker adds these to the package's import-map scope.
async function getPackageImports(packageJson, resolvedRoot, diagnostics, dependency) {
  const root = new URL(resolvedRoot);
  const manifest = new URL("package.json", root);
  const candidates = new Set();
  const entries = new Map();
  let files;

  const report = (specifier, error) => {
    diagnostics.set(
      `${dependency}:${specifier}`,
      `Unable to map import ${dependency}:${specifier}: ${error.message}`,
    );
  };

  for (const [specifier, target] of Object.entries(packageJson.imports)) {
    if (!specifier.startsWith("#")) continue;

    if (!specifier.includes("*")) {
      candidates.add(specifier);
      continue;
    }

    try {
      const selected = resolvePackageTarget(
        manifest,
        target,
        "*",
        specifier,
        manifest,
        true,
        true,
        false,
        BROWSER_CONDITIONS,
      );
      if (!selected) continue;
      const relativeTarget = `./${fileURLToPath(selected).slice(fileURLToPath(root).length).replaceAll("\\", "/")}`;

      if (!selected.href.startsWith(root.href) || !relativeTarget.includes("*")) {
        report(
          specifier,
          new Error(
            "A wildcard import without a local wildcard target cannot be enumerated; supply explicit imports in an HTML import map.",
          ),
        );
        continue;
      }

      files ??= await listPackageFiles(root);
      const matcher = patternMatcher(relativeTarget);
      for (const file of files) {
        const match = matcher.exec(file);
        if (match) candidates.add(specifier.replace("*", () => match[1]));
      }
    } catch (error) {
      report(specifier, error);
    }
  }

  for (const specifier of [...candidates].sort()) {
    try {
      const target = packageImportsResolve(specifier, manifest, BROWSER_CONDITIONS);

      if (target.protocol !== "file:") {
        throw new Error(`Resolved to \`${target.href}\`, which cannot be loaded in a browser.`);
      }

      entries.set(specifier, target.href);
    } catch (error) {
      if (error.code !== "ERR_PACKAGE_IMPORT_NOT_DEFINED") report(specifier, error);
    }
  }

  return entries;
}

// Find a package's real directory from its manifest, including packages with no module entry point.
// The caller supplies the URL of the project or module that owns the dependency.
function getPackageRoot(specifier, parent) {
  const packageJsonPath = findPackageJSON(specifier, new URL(parent));

  if (!packageJsonPath) {
    throw new Error(`Unable to locate package.json for ${specifier}`);
  }

  return new URL("./", pathToFileURL(realpathSync(packageJsonPath)));
}

// Resolved filesystem paths may contain node_modules at any depth; normalize Windows separators.
function isNodeModulesPath(pathname) {
  return pathname.replaceAll("\\", "/").includes("/node_modules/");
}

// Browser shortcuts must start with /node_modules/ or /~; nested node_modules segments are ordinary paths.
// A /~ path can also point to a linked package outside node_modules.
function isPackageResourcePath(pathname) {
  return pathname.startsWith("/node_modules/") || isResolvedPrefixPath(pathname);
}

// Decode /~ paths, locate /node_modules/ assets from the caller's context, or resolve relative URLs.
function resolveResourceUrl(value, parent) {
  const url = new URL(value, "http://localhost");

  if (isResolvedPrefixPath(url.pathname)) {
    return resourcePathToFileUrl(url);
  }

  if (url.pathname.startsWith("/node_modules/")) {
    const segments = url.pathname.slice("/node_modules/".length).split("/");
    const packageSegments = segments[0].startsWith("@") ? 2 : 1;
    const specifier = segments.slice(0, packageSegments).join("/");
    const root = getPackageRoot(specifier, parent);

    return new URL(`./${segments.slice(packageSegments).join("/")}${url.search}${url.hash}`, root);
  }

  return new URL(resolve(value, parent));
}

// Resolve the public /node_modules/ shortcut from the project, regardless of install layout.
function getResolvedHrefFromPathnameShortcut(pathname, parent) {
  try {
    return resolveResourceUrl(pathname, parent).href;
  } catch {
    // Preserve the fallback for local theme pack development.
    return new URL(`.${pathname}`, parent);
  }
}

async function getPackageJsonForProject({ userWorkspace, projectDirectory }) {
  for (const directory of [userWorkspace, projectDirectory]) {
    const packageJsonUrl = new URL("./package.json", directory);

    if (await checkResourceExists(packageJsonUrl)) {
      return {
        packageJson: JSON.parse(await fs.readFile(packageJsonUrl, "utf-8")),
        packageJsonUrl,
      };
    }
  }

  return { packageJson: {}, packageJsonUrl: new URL("./package.json", projectDirectory) };
}

const IMPORT_MAP_SELECTOR = 'head > script[type="importmap"], head > script[type="importmap-shim"]';

function getImportMap(html = "") {
  const script = parseHtml(html).querySelector(IMPORT_MAP_SELECTOR);

  return script ? JSON.parse(script.textContent) : { imports: {} };
}

function mergeImportMap(html = "", { imports = {}, scopes = {} } = {}, shouldShim = false) {
  if (Object.keys(imports).length === 0 && Object.keys(scopes).length === 0) {
    return html;
  }

  const root = parseHtml(html);
  const script = root.querySelector(IMPORT_MAP_SELECTOR);
  const head = root.querySelector("head");

  if (!script && !head) {
    return html;
  }

  const existing = script ? JSON.parse(script.textContent) : {};
  const mergedScopes = { ...scopes, ...existing.scopes };

  for (const scope of Object.keys(scopes)) {
    mergedScopes[scope] = { ...scopes[scope], ...existing.scopes?.[scope] };
  }

  const merged = { ...existing, imports: { ...imports, ...existing.imports } };

  if (Object.keys(mergedScopes).length > 0) {
    merged.scopes = mergedScopes;
  }

  const contents = JSON.stringify(merged, null, 2);

  if (script) {
    setHtmlText(script, contents);
    script.setAttribute("type", shouldShim ? "importmap-shim" : "importmap");
  } else {
    head?.prepend(
      createHtmlElement(
        "script",
        {
          type: shouldShim ? "importmap-shim" : "importmap",
        },
        contents,
      ),
    );
  }

  return root.toString();
}

// Both Lit hydration and JSX Signals must follow the map and precede user module scripts.
function insertAfterImportMap(html, scriptContents) {
  // Keep comment: true here too, so script insertion preserves the SSR markers per `mergeImportMap`.
  const root = parseHtml(html);
  const script = root.querySelector(IMPORT_MAP_SELECTOR);

  if (script) {
    script.after(scriptContents);
  } else {
    root.querySelector("head")?.prepend(scriptContents);
  }

  return root.toString();
}

export {
  getPackageExports,
  getPackageImports,
  getPackageRoot,
  isNodeModulesPath,
  resolveResourceUrl,
  getImportMap,
  getPackageJsonForProject,
  getResolvedHrefFromPathnameShortcut,
  insertAfterImportMap,
  isPackageResourcePath,
  mergeImportMap,
};
