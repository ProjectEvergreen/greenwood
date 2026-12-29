import fs from "node:fs";
import { isBuiltin } from "node:module";
import { getPackageRoot, getPackageExports, getPackageImports } from "./node-modules-utils.js";
import { fileUrlToResolvedPrefixPath, IMPORT_MAP_RESOLVED_PREFIX } from "./resource-utils.js";
import { resolve } from "./vendor/import-meta-resolve.js";

// Resolve from the package scope that owns the dependency.  Finding package.json is sufficient
// here because all callers use the result to derive the package root, and it also supports packages with no main entry point.
// https://unpkg.com/browse/@types/trusted-types@2.0.7/package.json
// Compatibility helper for callers expecting the package.json URL.
function resolveBareSpecifier(specifier, parent, diagnostics = new Map()) {
  let resolvedPath;

  try {
    if (isBuiltin(specifier)) {
      return specifier;
    }

    resolvedPath = new URL("./package.json", getPackageRoot(specifier, parent)).href;
  } catch (e) {
    diagnostics.set(
      specifier,
      `ERROR (${e.code}): unable to resolve specifier => \`${specifier}\`\n${e.message}`,
    );
  }

  return resolvedPath;
}

// Find the nearest complete package manifest for a file, skipping nested type-only manifests.
function derivePackageRoot(resolved) {
  if (!resolved || !resolved.startsWith("file:")) {
    return null;
  }

  let root = new URL("./", resolved);

  while (true) {
    const packageJsonUrl = new URL("./package.json", root);

    if (fs.existsSync(packageJsonUrl)) {
      // Skip nested manifests that only declare module type (e.g. Luxon).
      const { name, version } = JSON.parse(fs.readFileSync(packageJsonUrl, "utf-8"));

      if (name && version) {
        return root.href;
      }
    }

    const parent = new URL("../", root);

    if (parent.href === root.href) {
      return null;
    }

    root = parent;
  }
}

function updateImportMap(key, value, resolvedRoot, state) {
  const { importMap, scopes, directImports, projectScope, activeScope } = state;
  const normalizedKey = key.replace("./", "").replace(/\/\//g, "/").replace(/\\/g, "/");
  const target = fileUrlToResolvedPrefixPath(
    new URL(value.startsWith(".") ? value : `./${value}`, resolvedRoot),
  );
  importMap.set(normalizedKey, target);

  if (activeScope === projectScope) {
    directImports.set(normalizedKey, target);
  } else if (activeScope) {
    if (!scopes.has(activeScope)) scopes.set(activeScope, new Map());
    scopes.get(activeScope).set(normalizedKey, target);
  }
}

// For packages without exports, keep mapping files under the main entry's directory to import names.
async function walkLegacyMain(dependency, condition, resolvedRoot, state) {
  const matches = fs.promises.glob(condition.replace(/^\//, "") + "*", {
    cwd: new URL(resolvedRoot),
  });

  for await (const match of matches) {
    const relativePath = new URL(`./${match}`, resolvedRoot).href.replace(resolvedRoot, "");

    updateImportMap(
      `${dependency}/${match === "." ? "" : match}`,
      relativePath,
      resolvedRoot,
      state,
    );
  }
}

async function walkPackageForExports(dependency, packageJson, resolvedRoot, state) {
  const { diagnostics } = state;
  const { module, main } = packageJson;

  if (packageJson.exports !== undefined && packageJson.exports !== null) {
    const entries = await getPackageExports(packageJson, resolvedRoot, diagnostics, dependency);

    for (const [subpath, target] of entries) {
      const specifier = subpath === "." ? dependency : `${dependency}/${subpath.slice(2)}`;

      updateImportMap(specifier, target, resolvedRoot, state);
    }
  } else if (module) {
    updateImportMap(dependency, module, resolvedRoot, state);
  } else if (main) {
    // support packages that assume "deep" main imports
    // https://github.com/ProjectEvergreen/greenwood/issues/1602
    const root = main.split("/").slice(0, -1).join("/");

    updateImportMap(dependency, main, resolvedRoot, state);
    await walkLegacyMain(dependency, `${root}/*`, resolvedRoot, state);
  } else if (fs.existsSync(new URL("./index.js", resolvedRoot))) {
    // if an index.js file exists but with no main entry point, then it should count as a main entry point
    // https://docs.npmjs.com/cli/v7/configuring-npm/package-json#main
    // https://unpkg.com/browse/object-assign@4.1.1/package.json
    updateImportMap(dependency, "index.js", resolvedRoot, state);
  } else {
    // ex: https://unpkg.com/browse/uuid@3.4.0/package.json
    diagnostics.set(
      dependency,
      `WARNING: No supported entry point detected for => \`${dependency}\``,
    );
  }
}

// Browsers have no package scope for # imports, so map them in a scope for the package's own files.
async function walkPackageImports(dependency, packageJson, resolvedRoot, state) {
  const { diagnostics, scopes } = state;
  const scope = fileUrlToResolvedPrefixPath(new URL(resolvedRoot));
  const entries = await getPackageImports(packageJson, resolvedRoot, diagnostics, dependency);

  for (const [specifier, target] of entries) {
    if (!scopes.has(scope)) scopes.set(scope, new Map());
    scopes.get(scope).set(specifier, fileUrlToResolvedPrefixPath(new URL(target)));
  }
}

// we recursively cache / memoize walkedPackages to account for scenarios where Greenwood can (pre)render concurrently
async function walkPackageDependencies(packageJson, walkedPackages, parent, state) {
  const { diagnostics } = state;
  // support peer deps too, e.g. for Lume
  // https://app.unpkg.com/lume@0.3.0-alpha.46/files/package.json#L86
  // https://github.com/ProjectEvergreen/greenwood/issues/1869
  const dependencies = new Set([
    ...Object.keys(packageJson.dependencies || {}),
    ...Object.keys(packageJson.peerDependencies || {}),
  ]);

  for (const dependency of dependencies) {
    // isolate failures per dependency, so one package with an unexpected exports shape
    // degrades to an error for that package instead of silently dropping every remaining
    // dependency from the import map
    try {
      // An optional peer may legitimately be absent.
      // A regular dependency remains required, even when it is also declared as an optional peer.
      const isPeer =
        Object.hasOwn(packageJson.peerDependencies || {}, dependency) &&
        !Object.hasOwn(packageJson.dependencies || {}, dependency);
      const isOptionalPeer = isPeer && packageJson.peerDependenciesMeta?.[dependency]?.optional;
      const resolved = resolveBareSpecifier(
        dependency,
        parent,
        isOptionalPeer ? new Map() : diagnostics,
      );

      if (!resolved && isPeer && !isOptionalPeer) {
        diagnostics.set(
          dependency,
          `${diagnostics.get(dependency)}\nRequired peer of \`${packageJson.name || parent}\`: \`${dependency}@${packageJson.peerDependencies[dependency]}\``,
        );
      }

      if (resolved) {
        const resolvedRoot = isBuiltin(resolved) ? null : new URL("./", resolved).href;

        if (resolvedRoot) {
          const resolvedPackageJson =
            // @ts-expect-error see https://github.com/microsoft/TypeScript/issues/42866
            (await import(new URL("./package.json", resolvedRoot), { with: { type: "json" } }))
              .default;

          state.activeScope = fileUrlToResolvedPrefixPath(new URL("./", parent));
          await walkPackageForExports(dependency, resolvedPackageJson, resolvedRoot, state);
          state.activeScope = undefined;

          if (!walkedPackages.has(resolvedRoot)) {
            walkedPackages.add(resolvedRoot);

            if (resolvedPackageJson.imports) {
              await walkPackageImports(dependency, resolvedPackageJson, resolvedRoot, state);
            }

            await walkPackageDependencies(resolvedPackageJson, walkedPackages, resolved, state);
          }
        } else {
          // ignore built-ins since NodeJS resolves them automatically
          // https://github.com/nodejs/node/issues/56652
          // https://nodejs.org/api/modules.html#built-in-modules
          if (!isBuiltin(resolved)) {
            diagnostics.set(
              dependency,
              `WARNING: No package.json resolved for => \`${dependency}\`, resolved to \`${resolved}\``,
            );
          }
        }
      }
    } catch (e) {
      console.error(`Error building up import map for dependency => \`${dependency}\``, e);
    }
  }
}

async function walkPackageJson(packageJson = {}, walkedPackages = new Set(), parent) {
  const state = {
    importMap: new Map(),
    diagnostics: new Map(),
    scopes: new Map(),
    directImports: new Map(),
    projectScope: fileUrlToResolvedPrefixPath(new URL("./", parent)),
    activeScope: undefined,
  };
  await walkPackageDependencies(packageJson, walkedPackages, parent, state);
  const { importMap, directImports, scopes, diagnostics } = state;
  const resolvedImports = new Map([...importMap, ...directImports]);
  const scopedOverrides = {};

  // Browsers do not read package.json imports. Translate project-local aliases into
  // exact entries or directory prefixes; import maps cannot express wildcard substitutions.
  for (const [specifier, target] of Object.entries(packageJson.imports || {})) {
    const isPrefix = specifier.endsWith("/*");
    const key = isPrefix ? specifier.slice(0, -1) : specifier;
    const supportedKey =
      specifier.startsWith("#") &&
      specifier !== "#" &&
      !specifier.endsWith("/") &&
      !key.includes("*");
    const supportedTarget =
      typeof target === "string" &&
      target.startsWith("./") &&
      (isPrefix
        ? target.endsWith("/*") && !target.slice(0, -1).includes("*")
        : !target.includes("*"));

    if (!supportedKey || (target !== null && !supportedTarget)) {
      diagnostics.set(
        specifier,
        `WARNING: No automatic browser mapping for import alias => \`${specifier}\`. Use a local file target or matching directory /* patterns, or supply an import map in HTML.`,
      );
      continue;
    }

    try {
      resolvedImports.set(
        key,
        target === null
          ? null
          : fileUrlToResolvedPrefixPath(
              isPrefix ? new URL(target.slice(0, -1), parent) : new URL(resolve(specifier, parent)),
            ),
      );
    } catch (error) {
      diagnostics.set(
        specifier,
        `ERROR (${error.code}): unable to resolve import alias => \`${specifier}\`\n${error.message}`,
      );
    }
  }

  for (const [scope, entries] of scopes) {
    const overrides = Object.fromEntries(
      [...entries].filter(([key, target]) => resolvedImports.get(key) !== target),
    );

    if (Object.keys(overrides).length > 0) scopedOverrides[scope] = overrides;
  }

  return { importMap: resolvedImports, diagnostics, scopes: scopedOverrides };
}

export { walkPackageJson, resolveBareSpecifier, derivePackageRoot, IMPORT_MAP_RESOLVED_PREFIX };
