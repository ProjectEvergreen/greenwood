/*
 *
 * Manages web standard resource related operations for CSS.
 * This is a Greenwood default plugin.
 *
 */
import fs from "node:fs";
import path from "node:path";
import { generate, parse, walk } from "css-tree";
import { hashString } from "../../lib/hashing-utils.js";
import {
  getResolvedHrefFromPathnameShortcut,
  isPackageResourcePath,
} from "../../lib/node-modules-utils.js";
import { resolve } from "../../lib/vendor/import-meta-resolve.js";
import { isLocalLink, fileUrlToResolvedPrefixPath } from "../../lib/resource-utils.js";
import { derivePackageRoot } from "../../lib/walker-package-ranger.js";

// remote imports as printed by bundleCss
const REMOTE_IMPORT_REGEX = /@import url\('([^']*)'\)([^;]*);/g;
// only @charset, @layer statements and other imports can come before an @import
const IMPORT_PREAMBLE_REGEX = /^(?:@(?:charset|layer|import) (?:'[^']*'|[^'{;])*;)*/;

function hoistRemoteImports(css) {
  const [preamble] = css.match(IMPORT_PREAMBLE_REGEX);
  let imports = "";
  const rules = css.slice(preamble.length).replace(REMOTE_IMPORT_REGEX, (rule) => {
    imports += rule;
    return "";
  });

  return `${preamble}${imports}${rules}`;
}

function generateImportConditions(conditions) {
  return conditions.map((condition) => ` ${generate(condition)}`).join("");
}

function wrapImportConditions(css, conditions) {
  if (conditions.length === 0) {
    return css;
  }

  let imports = "";
  const rules = css.replace(REMOTE_IMPORT_REGEX, (rule, url, ownConditions) => {
    // an @import only takes one set of conditions, so a rule that already has its own is nested
    const href = ownConditions
      ? `data:text/css,${encodeURIComponent(rule).replaceAll("'", "%27")}`
      : url;

    imports += `@import url('${href}')${generateImportConditions(conditions)};`;
    return "";
  });
  const wrappedRules = conditions.reduceRight((wrapped, condition) => {
    const prelude = generate(condition);

    if (condition.type === "MediaQueryList") {
      return `@media ${prelude}{${wrapped}}`;
    } else if (condition.name?.toLowerCase() === "supports") {
      return `@supports ${prelude.slice("supports".length)}{${wrapped}}`;
    } else if (condition.type === "Function") {
      return `@layer ${prelude.slice("layer(".length, -1)}{${wrapped}}`;
    } else {
      return `@layer{${wrapped}}`;
    }
  }, rules);

  return `${imports}${wrappedRules}`;
}

function bundleCss(body, sourceUrl, compilation, workingUrl) {
  const { projectDirectory, outputDir, userWorkspace, scratchDir } = compilation.context;
  const ast = parse(body, {
    onParseError(error) {
      console.log(error.formattedMessage);
    },
  });
  let optimizedCss = "";

  walk(ast, {
    enter: function (node, item) {
      const { type, name, value, children } = node;

      if (type === "AtrulePrelude" && this.atrule.name === "import") {
        const [source, ...conditions] = children.toArray();
        const { value } = source;
        const segments = value.split("/") ?? "";
        const isBareSpecifier =
          segments[0].startsWith("@") ||
          (!segments[0].startsWith(".") && !segments[0].startsWith("/"));

        if (isLocalLink(value)) {
          if (value.startsWith(".") || value.startsWith("/") || isPackageResourcePath(value)) {
            const resolvedUrl = isPackageResourcePath(value)
              ? new URL(getResolvedHrefFromPathnameShortcut(value, projectDirectory))
              : value.startsWith("/")
                ? new URL(`.${value}`, userWorkspace)
                : new URL(value, workingUrl ?? sourceUrl);

            const importContents = fs.readFileSync(resolvedUrl, "utf-8");

            optimizedCss += wrapImportConditions(
              bundleCss(importContents, sourceUrl, compilation, resolvedUrl),
              conditions,
            );
          } else if (isBareSpecifier) {
            const parent = workingUrl ?? sourceUrl;
            const relativeUrl = new URL(`./${value}`, parent);
            // Resolve # import aliases through package.json imports instead of treating them as relative files.
            const resolvedUrl =
              workingUrl && !value.startsWith("#") && fs.existsSync(relativeUrl)
                ? relativeUrl
                : new URL(resolve(value, parent));
            const importContents = fs.readFileSync(resolvedUrl, "utf-8");

            optimizedCss += wrapImportConditions(
              bundleCss(importContents, sourceUrl, compilation, resolvedUrl),
              conditions,
            );
          } else {
            console.warn(`Unable to resolve ${value} from file => ${sourceUrl}`);
          }
        } else {
          optimizedCss += `@import url('${value}')${generateImportConditions(conditions)};`;
        }

        return walk.skip;
      } else if (type === "Url" && this.atrule?.name !== "import") {
        if (!isLocalLink(value) || value.startsWith("data:")) {
          optimizedCss += `url('${value}')`;
          return;
        }

        const { basePath } = compilation.config;

        /*
         * Our resolution algorithm works as follows:
         * 1. First, check if it is a shortcut alias to node_modules, in which we use Node's resolution algorithm
         * 2. Next, check if it is an absolute path "escape" hatch based path and just resolve to the user's workspace
         * 3. If there is a workingUrl, then just join the current value with the current working file we're processing
         * 4. If the starting file is in the scratch directory, likely means it is just an extracted inline <style> tag, so resolve to user workspace
         * 5. Lastly, match the current value with the current source file
         */
        const urlPrefix = value.startsWith(".") ? "" : "./";
        const resolvedUrl = isPackageResourcePath(value)
          ? new URL(getResolvedHrefFromPathnameShortcut(value, projectDirectory))
          : value.startsWith("/")
            ? new URL(`.${value}`, userWorkspace)
            : workingUrl
              ? new URL(`${urlPrefix}${value}`, workingUrl)
              : sourceUrl.href.startsWith(scratchDir.href)
                ? new URL(`./${value.replace(/\.\.\//g, "").replace("./", "")}`, userWorkspace)
                : new URL(`${urlPrefix}${value}`, sourceUrl);

        if (fs.existsSync(resolvedUrl)) {
          const isDev = process.env.__GWD_COMMAND__ === "develop";
          let finalValue = "";

          if (resolvedUrl.href.startsWith(userWorkspace.href)) {
            // truncate to just get /path/in/users/workspace.png
            finalValue = resolvedUrl.href.replace(userWorkspace.href, "/");
          } else {
            const resolvedRoot = derivePackageRoot(resolvedUrl.href);

            if (isDev) {
              finalValue = fileUrlToResolvedPrefixPath(resolvedUrl);
            } else if (resolvedRoot) {
              const { name } = JSON.parse(
                fs.readFileSync(new URL("./package.json", resolvedRoot), "utf-8"),
              );
              finalValue = `/node_modules/${name}/${resolvedUrl.href.slice(resolvedRoot.length)}`;
            } else {
              finalValue = `/assets/${resolvedUrl.pathname.split("/").pop()}`;
            }
          }

          if (!isDev) {
            const hash = hashString(fs.readFileSync(resolvedUrl, "utf-8"));
            const ext = resolvedUrl.pathname.split(".").pop();

            finalValue = finalValue.replace(`.${ext}`, `.${hash}.${ext}`);
            // "obfuscate" these file names since some hosting platforms may ignore node_modules within the build folder
            // https://github.com/ProjectEvergreen/greenwood/issues/1431
            finalValue = finalValue.replace("/node_modules/", "/node-modules/");

            fs.mkdirSync(new URL(`.${path.dirname(finalValue)}/`, outputDir), {
              recursive: true,
            });

            const destinationUrl = new URL(`.${finalValue}`, outputDir);

            // destination names are content-hashed, so an existing file is already correct
            if (!fs.existsSync(destinationUrl)) {
              fs.copyFileSync(resolvedUrl, destinationUrl);
            }
          }

          optimizedCss += `url('${basePath}${finalValue}')`;
        } else {
          console.warn(
            `Unable to locate ${value}.  You may need to manually copy this file from its source location to the build output directory.`,
          );
          optimizedCss += `url('${value}')`;
        }
      } else if (type === "Atrule" && name !== "import") {
        optimizedCss += `@${name} `;
      } else if (type === "AtrulePrelude" && this.atrule.name !== "import") {
        optimizedCss += generate(node);

        return walk.skip;
      } else if (type === "TypeSelector") {
        optimizedCss += name;
      } else if (type === "IdSelector") {
        optimizedCss += `#${name}`;
      } else if (type === "ClassSelector") {
        optimizedCss += `.${name}`;
      } else if (type === "NestingSelector") {
        optimizedCss += "&";
      } else if (type === "PseudoClassSelector") {
        optimizedCss += `:${name}`;

        if (children) {
          switch (name) {
            case "dir":
            case "host":
            case "is":
            case "has":
            case "lang":
            case "not":
            case "nth-child":
            case "nth-last-child":
            case "nth-of-type":
            case "nth-last-of-type":
            case "where":
              optimizedCss += "(";
              break;
            default:
              break;
          }
        }
      } else if (type === "PseudoElementSelector") {
        optimizedCss += `::${name}`;

        switch (name) {
          case "highlight":
          case "part":
          case "slotted":
          case "view-transition-group":
          case "view-transition-image-pair":
          case "view-transition-old":
          case "view-transition-new":
            optimizedCss += "(";
            break;
          default:
            break;
        }
      } else if (type === "Function") {
        /* ex: border-left: 3px solid var(--color-secondary); */
        if (
          this.declaration &&
          item.prev &&
          item.prev.data.type !== "Operator" &&
          item.prev.data.type !== "Url"
        ) {
          optimizedCss += " ";
        }
        optimizedCss += `${name}(`;
      } else if (type === "Parentheses" || type === "SupportsDeclaration") {
        optimizedCss += "(";
      } else if (type === "Block") {
        optimizedCss += "{";
      } else if (type === "AttributeSelector") {
        optimizedCss += "[";
      } else if (type === "Combinator") {
        optimizedCss += name;
      } else if (type === "Nth") {
        const { nth } = node;

        switch (nth.type) {
          case "AnPlusB":
            if (nth.a) {
              optimizedCss += nth.a === "-1" ? "-n" : `${nth.a}n`;
            }
            if (nth.b) {
              optimizedCss += nth.a ? `+${nth.b}` : nth.b;
            }
            break;
          default:
            break;
        }
      } else if (type === "Declaration") {
        optimizedCss += `${node.property}:`;
      } else if (
        type === "Identifier" ||
        type === "Hash" ||
        type === "Dimension" ||
        type === "Number" ||
        (type === "String" && this.atrule?.type !== "import") ||
        type === "Operator" ||
        type === "Raw" ||
        type === "Percentage"
      ) {
        if (item && item.prev && type !== "Operator" && item.prev.data.type !== "Operator") {
          optimizedCss += " ";
        }

        switch (type) {
          case "Dimension":
            optimizedCss += `${value}${node.unit}`;
            break;
          case "Percentage":
            optimizedCss += `${value}%`;
            break;
          case "Hash":
            optimizedCss += `#${value}`;
            break;
          case "Identifier":
            optimizedCss += name;
            break;
          case "Number":
            optimizedCss += value;
            break;
          case "Operator":
            optimizedCss += value;
            break;
          case "String":
            optimizedCss += `'${value}'`;
            break;
          case "Raw":
            optimizedCss += `${value.trim()}`;
            break;
          default:
            break;
        }
      }
    },
    leave: function (node, item) {
      switch (node.type) {
        case "Atrule":
          if (!node.block && node.name !== "import") {
            optimizedCss += ";";
          }
          break;
        case "Block":
          optimizedCss += "}";
          break;
        case "Function":
        case "Parentheses":
        case "SupportsDeclaration":
          optimizedCss += ")";
          break;
        case "PseudoClassSelector":
          if (node.children) {
            switch (node.name) {
              case "dir":
              case "host":
              case "is":
              case "has":
              case "lang":
              case "not":
              case "nth-child":
              case "nth-last-child":
              case "nth-last-of-type":
              case "nth-of-type":
              case "where":
                optimizedCss += ")";
                break;
              default:
                break;
            }
          }
          break;
        case "PseudoElementSelector":
          switch (node.name) {
            case "highlight":
            case "part":
            case "slotted":
            case "view-transition-group":
            case "view-transition-image-pair":
            case "view-transition-old":
            case "view-transition-new":
              optimizedCss += ")";
              break;
            default:
              break;
          }
          break;
        case "Declaration":
          if (node.important) {
            optimizedCss += "!important";
          }

          if (item?.next || (item?.prev && !item?.next)) {
            optimizedCss += ";";
          }

          break;
        case "Selector":
          if (item.next) {
            optimizedCss += ",";
          }
          break;
        case "AttributeSelector":
          if (node.matcher) {
            // TODO better way to do this?
            // https://github.com/csstree/csstree/issues/207
            const name = node.name.name;
            const value =
              node.value.type === "Identifier" ? node.value.name : `'${node.value.value}'`;

            optimizedCss = optimizedCss.replace(
              `${name}${value}`,
              () => `${name}${node.matcher}${value}`,
            );
          }
          optimizedCss += "]";
          break;
        default:
          break;
      }
    },
  });

  return optimizedCss;
}

class StandardCssResource {
  constructor(compilation) {
    this.compilation = compilation;
    this.extensions = ["css"];
    this.contentType = "text/css";
  }

  async shouldServe(url) {
    return url.protocol === "file:" && this.extensions.indexOf(url.pathname.split(".").pop()) >= 0;
  }

  async serve(url) {
    const body = await fs.promises.readFile(url, "utf-8");

    return new Response(body, {
      headers: {
        "Content-Type": this.contentType,
      },
    });
  }

  async shouldIntercept(url, request, response) {
    return (
      (url.protocol === "file:" &&
        (response.headers.get("Content-Type")?.indexOf(this.contentType) >= 0 ||
          request.headers.get("Accept")?.indexOf(this.contentType) >= 0)) ||
      request.headers.get("Accept")?.indexOf("text/javascript") > 0 ||
      url.searchParams?.get("polyfill") === "type-css"
    );
  }

  async intercept(url, request, response) {
    let body =
      this.compilation.config.optimization !== "none"
        ? hoistRemoteImports(bundleCss(await response.text(), url, this.compilation))
        : await response.text();
    let headers = new Headers();

    if (
      (request.headers.get("Accept")?.indexOf("text/javascript") >= 0 ||
        url.searchParams?.get("polyfill") === "type-css") &&
      !url.searchParams.has("type")
    ) {
      const contents = body.replace(/\r?\n|\r/g, " ").replace(/\\/g, "\\\\");

      body = `const sheet = new CSSStyleSheet();sheet.replaceSync(\`${contents}\`);export default sheet;`;
      headers.set("Content-Type", "text/javascript");
    }

    return new Response(body, { headers });
  }
}

const greenwoodPluginStandardCss = {
  type: "resource",
  name: "plugin-standard-css",
  provider: (compilation) => new StandardCssResource(compilation),
};

export { greenwoodPluginStandardCss };
