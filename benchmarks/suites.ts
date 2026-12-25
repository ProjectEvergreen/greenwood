import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export interface SuiteSetupResult {
  cwd: string;
  outputDir: string;
  synthetic: boolean;
}

export interface SuiteDefinition {
  id: string;
  label: string;
  description: string;
  setup: (workRoot: string, repoRoot: string) => Promise<SuiteSetupResult>;
}

type FileEntry = readonly [filePath: string, content: string];

async function writeFilesInBatches(entries: readonly FileEntry[], batchSize = 100): Promise<void> {
  for (let i = 0; i < entries.length; i += batchSize) {
    const batch = entries.slice(i, i + batchSize);
    await Promise.all(batch.map(([filePath, content]) => fs.writeFile(filePath, content)));
  }
}

async function setupMarkdownSuite(
  suiteDir: string,
  repoRoot: string,
  pageCount: number,
): Promise<SuiteSetupResult> {
  const pagesDir = path.join(suiteDir, "src", "pages");
  const postsDir = path.join(pagesDir, "posts");
  const layoutsDir = path.join(suiteDir, "src", "layouts");
  const stylesDir = path.join(suiteDir, "src", "styles");

  await fs.rm(suiteDir, { recursive: true, force: true });
  await Promise.all([
    fs.mkdir(postsDir, { recursive: true }),
    fs.mkdir(layoutsDir, { recursive: true }),
    fs.mkdir(stylesDir, { recursive: true }),
  ]);

  const markdownPluginUrl = pathToFileURL(
    path.join(repoRoot, "packages", "plugin-markdown", "src", "index.js"),
  ).href;

  const greenwoodConfig = `import { greenwoodPluginMarkdown } from ${JSON.stringify(markdownPluginUrl)};

export default {
  plugins: [greenwoodPluginMarkdown()],
};
`;

  const appLayout = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Greenwood Markdown Benchmark</title>
    <link rel="stylesheet" href="/styles/main.css" />
  </head>
  <body>
    <header>
      <nav><a href="/">Home</a></nav>
    </header>
    <main>
      <content-outlet></content-outlet>
    </main>
    <footer>Greenwood Benchmark Suite</footer>
  </body>
</html>
`;

  const mainCss = `:root {
  color-scheme: light dark;
  font-family: system-ui, -apple-system, sans-serif;
}

body {
  margin: 0 auto;
  max-width: 72ch;
  padding: 2rem 1rem;
  line-height: 1.6;
}

pre {
  overflow-x: auto;
  padding: 1rem;
  border-radius: 6px;
}
`;

  const indexPage = `---
title: Benchmark Index
---

# Greenwood Markdown Scaling Benchmark

This synthetic site contains ${pageCount} generated Markdown pages.
`;

  await Promise.all([
    fs.writeFile(path.join(suiteDir, "package.json"), JSON.stringify({ type: "module" }, null, 2)),
    fs.writeFile(path.join(suiteDir, "greenwood.config.js"), greenwoodConfig),
    fs.writeFile(path.join(layoutsDir, "app.html"), appLayout),
    fs.writeFile(path.join(stylesDir, "main.css"), mainCss),
    fs.writeFile(path.join(pagesDir, "index.md"), indexPage),
  ]);

  const postEntries: FileEntry[] = [];

  for (let i = 1; i <= pageCount; i += 1) {
    const slug = `post-${String(i).padStart(4, "0")}`;
    const prevLink =
      i > 1 ? `[Previous Post](/posts/post-${String(i - 1).padStart(4, "0")}/)` : "Start";
    const nextLink =
      i < pageCount ? `[Next Post](/posts/post-${String(i + 1).padStart(4, "0")}/)` : "End";

    const content = `---
title: Benchmark Post ${i}
description: Synthetic Markdown benchmark document number ${i}
collection: posts
order: ${i}
---

# Benchmark Post ${i}

This is generated benchmark content for page **${i}** of ${pageCount}. It exercises frontmatter parsing, Markdown-to-HTML transformation, layout merging, and file generation.

## Section One

- Item A for post ${i} with *emphasis* and \`inlineCode(${i})\`
- Item B referencing ${prevLink} and ${nextLink}
- Item C validating list and link serialization

## Code Sample

\`\`\`js
export function computeValue(input = ${i}) {
  return input * 2 + 1;
}
\`\`\`

> Greenwood focuses on modern web standards and developer ergonomics.

## Summary

Paragraph closing out benchmark page ${i} with consistent text size across runs so timing comparisons remain reproducible.
`;

    postEntries.push([path.join(postsDir, `${slug}.md`), content]);
  }

  await writeFilesInBatches(postEntries);

  return {
    cwd: suiteDir,
    outputDir: path.join(suiteDir, "public"),
    synthetic: true,
  };
}

async function setupWccPrerenderSuite(
  suiteDir: string,
  pageCount: number,
): Promise<SuiteSetupResult> {
  const pagesDir = path.join(suiteDir, "src", "pages");
  const itemsDir = path.join(pagesDir, "items");
  const layoutsDir = path.join(suiteDir, "src", "layouts");
  const componentsDir = path.join(suiteDir, "src", "components");
  const stylesDir = path.join(suiteDir, "src", "styles");

  await fs.rm(suiteDir, { recursive: true, force: true });
  await Promise.all([
    fs.mkdir(itemsDir, { recursive: true }),
    fs.mkdir(layoutsDir, { recursive: true }),
    fs.mkdir(componentsDir, { recursive: true }),
    fs.mkdir(stylesDir, { recursive: true }),
  ]);

  const greenwoodConfig = `export default {
  prerender: true,
};
`;

  const appLayout = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Greenwood WCC Prerender Benchmark</title>
    <link rel="stylesheet" href="/styles/theme.css" />
    <script type="module" src="/components/header.js"></script>
    <script type="module" src="/components/card.js"></script>
    <script type="module" src="/components/footer.js"></script>
  </head>
  <body>
    <bench-header></bench-header>
    <main>
      <content-outlet></content-outlet>
    </main>
    <bench-footer></bench-footer>
  </body>
</html>
`;

  const themeCss = `:root {
  --accent: #135;
  --surface: #f7f9fc;
  --text: #1a202c;
}

body {
  margin: 0;
  font-family: system-ui, sans-serif;
  color: var(--text);
  background: var(--surface);
}

main {
  max-width: 64rem;
  margin: 0 auto;
  padding: 2rem 1rem;
}
`;

  const headerComponent = `export default class BenchHeader extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }
    this.shadowRoot.innerHTML = \`
      <style>
        header {
          padding: 1rem 2rem;
          background: #135;
          color: #fff;
          display: flex;
          justify-content: space-between;
        }
        a { color: #fff; text-decoration: none; }
      </style>
      <header>
        <strong>Greenwood WCC Benchmark</strong>
        <nav><a href="/">Home</a></nav>
      </header>
    \`;
  }
}

customElements.define("bench-header", BenchHeader);
`;

  const cardComponent = `export default class BenchCard extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }
    const heading = this.getAttribute("heading") || "Untitled";
    const index = this.getAttribute("index") || "0";
    this.shadowRoot.innerHTML = \`
      <style>
        article {
          background: #fff;
          border: 1px solid #d0d7de;
          border-radius: 8px;
          padding: 1.25rem;
          margin-bottom: 1rem;
        }
        h2 { margin-top: 0; }
      </style>
      <article data-index="\${index}">
        <h2>\${heading}</h2>
        <slot></slot>
      </article>
    \`;
  }
}

customElements.define("bench-card", BenchCard);
`;

  const footerComponent = `export default class BenchFooter extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }
    this.shadowRoot.innerHTML = \`
      <style>
        footer {
          padding: 1rem 2rem;
          text-align: center;
          color: #57606a;
          font-size: 0.875rem;
        }
      </style>
      <footer>Built with Greenwood &amp; WCC</footer>
    \`;
  }
}

customElements.define("bench-footer", BenchFooter);
`;

  const indexHtml = `<h1>WCC Prerender &amp; Bundle Benchmark</h1>
<bench-card heading="Overview" index="0">
  <p>Prerendering ${pageCount} pages with Shadow DOM custom elements and Rollup bundling.</p>
</bench-card>
`;

  await Promise.all([
    fs.writeFile(path.join(suiteDir, "package.json"), JSON.stringify({ type: "module" }, null, 2)),
    fs.writeFile(path.join(suiteDir, "greenwood.config.js"), greenwoodConfig),
    fs.writeFile(path.join(layoutsDir, "app.html"), appLayout),
    fs.writeFile(path.join(stylesDir, "theme.css"), themeCss),
    fs.writeFile(path.join(componentsDir, "header.js"), headerComponent),
    fs.writeFile(path.join(componentsDir, "card.js"), cardComponent),
    fs.writeFile(path.join(componentsDir, "footer.js"), footerComponent),
    fs.writeFile(path.join(pagesDir, "index.html"), indexHtml),
  ]);

  const pageEntries: FileEntry[] = [];

  for (let i = 1; i <= pageCount; i += 1) {
    const slug = `item-${String(i).padStart(3, "0")}`;
    const html = `<h1>Component Page ${i}</h1>
<bench-card heading="Card A (${i})" index="${i}">
  <p>Prerendered content for item ${i} exercising declarative shadow DOM serialization.</p>
</bench-card>
<bench-card heading="Card B (${i})" index="${i}-b">
  <p>Secondary card verifying multi-instance custom element rendering and shared bundle reuse.</p>
</bench-card>
`;
    pageEntries.push([path.join(itemsDir, `${slug}.html`), html]);
  }

  await writeFilesInBatches(pageEntries);

  return {
    cwd: suiteDir,
    outputDir: path.join(suiteDir, "public"),
    synthetic: true,
  };
}

function generateUtilityCss(ruleCount: number): string {
  const rules = [
    ".surface-pattern { background-image: url('../assets/pattern.svg'); background-repeat: repeat; }",
  ];

  for (let i = 1; i <= ruleCount; i += 1) {
    const space = (i % 12) * 0.25;
    rules.push(
      `.u-pad-${i} { padding: ${space}rem; margin-block: ${(space / 2).toFixed(3)}rem; }`,
      `.u-grid-${i} { display: grid; grid-template-columns: repeat(${(i % 4) + 1}, minmax(0, 1fr)); gap: ${space}rem; }`,
    );
  }

  rules.push(
    "@media (max-width: 768px) { .layout-shell { grid-template-columns: 1fr; padding: 1rem; } .hide-mobile { display: none; } }",
    "@keyframes bench-fade-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }",
    ".animate-in { animation: bench-fade-in 240ms ease-out both; }",
  );

  return `${rules.join("\n")}\n`;
}

async function setupFullstackSsrSuite(suiteDir: string): Promise<SuiteSetupResult> {
  const pagesDir = path.join(suiteDir, "src", "pages");
  const reportsDir = path.join(pagesDir, "reports");
  const docsDir = path.join(pagesDir, "docs");
  const apiDir = path.join(pagesDir, "api");
  const layoutsDir = path.join(suiteDir, "src", "layouts");
  const componentsDir = path.join(suiteDir, "src", "components");
  const libDir = path.join(suiteDir, "src", "lib");
  const stylesDir = path.join(suiteDir, "src", "styles");
  const assetsDir = path.join(suiteDir, "src", "assets");

  await fs.rm(suiteDir, { recursive: true, force: true });
  await Promise.all([
    fs.mkdir(reportsDir, { recursive: true }),
    fs.mkdir(docsDir, { recursive: true }),
    fs.mkdir(apiDir, { recursive: true }),
    fs.mkdir(layoutsDir, { recursive: true }),
    fs.mkdir(componentsDir, { recursive: true }),
    fs.mkdir(libDir, { recursive: true }),
    fs.mkdir(stylesDir, { recursive: true }),
    fs.mkdir(assetsDir, { recursive: true }),
  ]);

  const files: FileEntry[] = [];

  files.push([path.join(suiteDir, "package.json"), JSON.stringify({ type: "module" }, null, 2)]);

  files.push([
    path.join(suiteDir, "greenwood.config.js"),
    `export default {
  prerender: true,
};
`,
  ]);

  // SVG asset referenced from CSS url()
  files.push([
    path.join(assetsDir, "pattern.svg"),
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
  <circle cx="4" cy="4" r="1.5" fill="#cbd5e1" />
  <circle cx="16" cy="16" r="1.5" fill="#cbd5e1" />
</svg>
`,
  ]);

  // Multi-file CSS with @import chains, custom properties, url() refs, media queries, animations
  files.push([
    path.join(stylesDir, "tokens.css"),
    `:root {
  --color-bg: #f8fafc;
  --color-surface: #ffffff;
  --color-border: #cbd5e1;
  --color-text: #0f172a;
  --color-muted: #475569;
  --color-brand: #0f766e;
  --color-brand-dark: #115e59;
  --radius-sm: 4px;
  --radius-md: 8px;
  --radius-lg: 14px;
  --shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.08);
  --shadow-md: 0 8px 24px rgba(15, 23, 42, 0.12);
}
`,
  ]);

  files.push([
    path.join(stylesDir, "reset.css"),
    `*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; font-family: system-ui, -apple-system, sans-serif; color: var(--color-text); background: var(--color-bg); }
img, svg { max-width: 100%; display: block; }
a { color: var(--color-brand); text-decoration: none; }
a:hover { color: var(--color-brand-dark); text-decoration: underline; }
`,
  ]);

  files.push([
    path.join(stylesDir, "layout.css"),
    `.layout-shell { max-width: 80rem; margin: 0 auto; padding: 2rem 1.5rem; display: grid; gap: 1.5rem; }
.layout-sidebar { display: grid; grid-template-columns: 16rem minmax(0, 1fr); gap: 2rem; }
.panel { background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-md); padding: 1.25rem; box-shadow: var(--shadow-sm); }
`,
  ]);

  files.push([
    path.join(stylesDir, "components.css"),
    `.badge { display: inline-flex; align-items: center; padding: 0.125rem 0.5rem; border-radius: 999px; font-size: 0.75rem; font-weight: 600; background: #ccfbf1; color: var(--color-brand-dark); }
.data-table { width: 100%; border-collapse: collapse; }
.data-table th, .data-table td { text-align: left; padding: 0.75rem; border-bottom: 1px solid var(--color-border); }
.btn { display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.5rem 1rem; border-radius: var(--radius-sm); border: 1px solid var(--color-brand); background: var(--color-brand); color: #fff; cursor: pointer; }
.btn:hover { background: var(--color-brand-dark); }
`,
  ]);

  files.push([path.join(stylesDir, "utilities.css"), generateUtilityCss(120)]);

  files.push([
    path.join(stylesDir, "app.css"),
    `@import "./tokens.css";
@import "./reset.css";
@import "./layout.css";
@import "./components.css";
@import "./utilities.css";
`,
  ]);

  files.push([
    path.join(stylesDir, "dashboard.css"),
    `@import "./tokens.css";
.dashboard-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; }
.metric-tile { background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-lg); padding: 1.5rem; box-shadow: var(--shadow-md); }
.metric-tile__value { font-size: 2rem; font-weight: 700; color: var(--color-brand); }
@media (max-width: 960px) { .dashboard-grid { grid-template-columns: 1fr; } }
`,
  ]);

  files.push([
    path.join(stylesDir, "catalog.css"),
    `@import "./tokens.css";
.catalog-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr)); gap: 1.25rem; }
.catalog-card { background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-md); padding: 1rem; }
.catalog-card__price { font-weight: 700; color: var(--color-brand-dark); }
`,
  ]);

  // Shared JS modules imported by components, SSR pages, and API routes
  files.push([
    path.join(libDir, "format.js"),
    `export function formatCurrency(cents) {
  return \`$\${(cents / 100).toFixed(2)}\`;
}

export function slugify(input) {
  return String(input)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function formatPercent(value) {
  return \`\${(value * 100).toFixed(1)}%\`;
}

export function truncate(text, maxLength = 80) {
  return text.length > maxLength ? \`\${text.slice(0, maxLength - 1)}...\` : text;
}
`,
  ]);

  files.push([
    path.join(libDir, "validation.js"),
    `export function parsePositiveInt(raw, fallback = 1) {
  const parsed = Number.parseInt(String(raw ?? ""), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function sanitizeQuery(raw) {
  return String(raw ?? "").trim().slice(0, 64).toLowerCase();
}

export function validatePayload(body, requiredKeys) {
  const missing = requiredKeys.filter((key) => body?.[key] === undefined || body?.[key] === "");
  return { valid: missing.length === 0, missing };
}
`,
  ]);

  files.push([
    path.join(libDir, "data.js"),
    `import { formatCurrency, slugify } from "./format.js";

const CATEGORIES = ["widgets", "adapters", "plugins", "themes"];

export const CATALOG_ITEMS = Array.from({ length: 40 }, (_, index) => {
  const id = index + 1;
  const name = \`Greenwood Module \${id}\`;
  const priceCents = 1500 + id * 250;
  return {
    id,
    slug: slugify(name),
    name,
    category: CATEGORIES[index % CATEGORIES.length],
    priceCents,
    priceFormatted: formatCurrency(priceCents),
    downloads: 1000 + id * 137,
  };
});

export function filterCatalog({ query = "", category = "", limit = 20 } = {}) {
  return CATALOG_ITEMS.filter((item) => {
    const matchesQuery = !query || item.name.toLowerCase().includes(query);
    const matchesCategory = !category || item.category === category;
    return matchesQuery && matchesCategory;
  }).slice(0, limit);
}

export function computeSummary(items = CATALOG_ITEMS) {
  const totalDownloads = items.reduce((sum, item) => sum + item.downloads, 0);
  const avgPriceCents =
    items.length > 0
      ? Math.round(items.reduce((sum, item) => sum + item.priceCents, 0) / items.length)
      : 0;
  return {
    count: items.length,
    totalDownloads,
    avgPriceFormatted: formatCurrency(avgPriceCents),
  };
}
`,
  ]);

  files.push([
    path.join(libDir, "state.js"),
    `export function createStore(initialState) {
  let state = { ...initialState };
  const listeners = new Set();

  return {
    getState: () => state,
    setState(patch) {
      state = { ...state, ...patch };
      for (const listener of listeners) {
        listener(state);
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
`,
  ]);

  // Shared Web Components & browser entry scripts (exercises Rollup client code-splitting)
  const componentDefinitions: readonly FileEntry[] = [
    [
      "header.js",
      `import { slugify } from "../lib/format.js";

export default class FullstackHeader extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }
    const brand = this.getAttribute("brand") || "Greenwood Fullstack";
    this.shadowRoot.innerHTML = \`
      <style>
        header { display: flex; justify-content: space-between; align-items: center; padding: 1rem 1.5rem; background: #0f172a; color: #fff; }
        nav { display: flex; gap: 1rem; }
        a { color: #e2e8f0; text-decoration: none; }
      </style>
      <header data-brand="\${slugify(brand)}">
        <strong>\${brand}</strong>
        <nav>
          <a href="/">Home</a>
          <a href="/dashboard/">Dashboard</a>
          <a href="/catalog/">Catalog</a>
          <a href="/docs/guide-01/">Docs</a>
        </nav>
      </header>
    \`;
  }
}

customElements.define("fs-header", FullstackHeader);
`,
    ],
    [
      "footer.js",
      `export default class FullstackFooter extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }
    this.shadowRoot.innerHTML = \`
      <style>
        footer { padding: 1.5rem; text-align: center; color: #475569; border-top: 1px solid #cbd5e1; }
      </style>
      <footer>Greenwood Fullstack Rollup &amp; CSS Benchmark</footer>
    \`;
  }
}

customElements.define("fs-footer", FullstackFooter);
`,
    ],
    [
      "card.js",
      `import { truncate } from "../lib/format.js";

export default class FullstackCard extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }
    const title = truncate(this.getAttribute("title") || "Card", 48);
    const badge = this.getAttribute("badge") || "";
    this.shadowRoot.innerHTML = \`
      <style>
        section { background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 1rem; }
        h3 { margin: 0 0 0.5rem; font-size: 1.05rem; }
      </style>
      <section>
        <h3>\${title} \${badge ? \`<small>[\${badge}]</small>\` : ""}</h3>
        <slot></slot>
      </section>
    \`;
  }
}

customElements.define("fs-card", FullstackCard);
`,
    ],
    [
      "badge.js",
      `import { formatPercent } from "../lib/format.js";

export default class FullstackBadge extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }
    const ratio = Number.parseFloat(this.getAttribute("ratio") || "0");
    this.shadowRoot.innerHTML = \`<span>\${formatPercent(ratio)}</span>\`;
  }
}

customElements.define("fs-badge", FullstackBadge);
`,
    ],
    [
      "table.js",
      `import { formatCurrency } from "../lib/format.js";

export default class FullstackTable extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }
    const rows = Number.parseInt(this.getAttribute("rows") || "3", 10);
    const items = Array.from({ length: rows }, (_, idx) => {
      return \`<tr><td>Row \${idx + 1}</td><td>\${formatCurrency((idx + 1) * 995)}</td></tr>\`;
    }).join("");
    this.shadowRoot.innerHTML = \`<table><tbody>\${items}</tbody></table>\`;
  }
}

customElements.define("fs-table", FullstackTable);
`,
    ],
    [
      "filter-bar.js",
      `import { createStore } from "../lib/state.js";
import { sanitizeQuery } from "../lib/validation.js";

const store = createStore({ query: "" });

export default class FilterBar extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }
    const initial = sanitizeQuery(this.getAttribute("query"));
    store.setState({ query: initial });
    this.shadowRoot.innerHTML = \`<div class="filter-bar">Filter: \${store.getState().query || "all"}</div>\`;
  }
}

customElements.define("fs-filter-bar", FilterBar);
`,
    ],
    [
      "dashboard-client.js",
      `import { computeSummary } from "../lib/data.js";
import { createStore } from "../lib/state.js";

const store = createStore({ summary: computeSummary() });

export function hydrateDashboard() {
  return store.getState().summary;
}

if (typeof document !== "undefined") {
  document.documentElement.dataset.dashboardReady = String(store.getState().summary.count);
}
`,
    ],
    [
      "catalog-client.js",
      `import { filterCatalog } from "../lib/data.js";
import { sanitizeQuery } from "../lib/validation.js";

export function searchCatalog(term) {
  return filterCatalog({ query: sanitizeQuery(term), limit: 10 });
}

if (typeof document !== "undefined") {
  document.documentElement.dataset.catalogReady = String(searchCatalog("").length);
}
`,
    ],
  ];

  for (const [fileName, source] of componentDefinitions) {
    files.push([path.join(componentsDir, fileName), source]);
  }

  // Layouts
  files.push([
    path.join(layoutsDir, "app.html"),
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Greenwood Fullstack Benchmark</title>
    <link rel="stylesheet" href="/styles/app.css" />
    <script type="module" src="/components/header.js"></script>
    <script type="module" src="/components/card.js"></script>
    <script type="module" src="/components/footer.js"></script>
  </head>
  <body>
    <fs-header brand="Greenwood Fullstack"></fs-header>
    <main class="layout-shell surface-pattern">
      <content-outlet></content-outlet>
    </main>
    <fs-footer></fs-footer>
  </body>
</html>
`,
  ]);

  // Dynamic SSR pages (12 SSR routes -> exercises getRollupConfigForSsrPages + SSR shell prerender)
  files.push([
    path.join(pagesDir, "index.js"),
    `import { computeSummary, filterCatalog } from "../lib/data.js";

export default class HomePage extends HTMLElement {
  connectedCallback() {
    const summary = computeSummary();
    const featured = filterCatalog({ limit: 4 })
      .map((item) => \`<li>\${item.name} — \${item.priceFormatted}</li>\`)
      .join("");
    this.innerHTML = \`
      <section class="panel animate-in">
        <h1>Fullstack SSR Overview</h1>
        <p>\${summary.count} modules, avg \${summary.avgPriceFormatted}</p>
        <ul>\${featured}</ul>
      </section>
    \`;
  }
}
`,
  ]);

  files.push([
    path.join(pagesDir, "dashboard.js"),
    `import { computeSummary } from "../lib/data.js";

export async function getFrontmatter() {
  return {
    title: "Dashboard",
    imports: [
      "/styles/dashboard.css",
      "/components/badge.js",
      "/components/table.js",
      "/components/dashboard-client.js",
    ],
  };
}

export async function getBody() {
  const summary = computeSummary();
  return \`
    <section class="dashboard-grid">
      <div class="metric-tile">
        <h2>Modules</h2>
        <div class="metric-tile__value">\${summary.count}</div>
      </div>
      <div class="metric-tile">
        <h2>Downloads</h2>
        <div class="metric-tile__value">\${summary.totalDownloads}</div>
      </div>
      <div class="metric-tile">
        <h2>Average Price</h2>
        <div class="metric-tile__value">\${summary.avgPriceFormatted}</div>
      </div>
    </section>
    <fs-badge ratio="0.875"></fs-badge>
    <fs-table rows="5"></fs-table>
  \`;
}
`,
  ]);

  files.push([
    path.join(pagesDir, "catalog.js"),
    `import { filterCatalog } from "../lib/data.js";
import { sanitizeQuery } from "../lib/validation.js";

export async function getFrontmatter() {
  return {
    title: "Catalog",
    imports: [
      "/styles/catalog.css",
      "/components/filter-bar.js",
      "/components/catalog-client.js",
    ],
  };
}

export async function getBody(_compilation, _page, request) {
  const url = new URL(request.url);
  const query = sanitizeQuery(url.searchParams.get("q"));
  const items = filterCatalog({ query, limit: 12 });
  const cards = items
    .map(
      (item) => \`
      <article class="catalog-card">
        <h3>\${item.name}</h3>
        <span class="badge">\${item.category}</span>
        <p class="catalog-card__price">\${item.priceFormatted}</p>
      </article>\`,
    )
    .join("");

  return \`
    <fs-filter-bar query="\${query}"></fs-filter-bar>
    <section class="catalog-list">\${cards}</section>
  \`;
}
`,
  ]);

  for (let i = 1; i <= 9; i += 1) {
    const num = String(i).padStart(2, "0");
    files.push([
      path.join(reportsDir, `report-${num}.js`),
      `import { computeSummary, filterCatalog } from "../../lib/data.js";
import { parsePositiveInt } from "../../lib/validation.js";

export async function getFrontmatter() {
  return {
    title: "Report ${num}",
    imports: ["/styles/dashboard.css", "/components/table.js", "/components/badge.js"],
  };
}

export async function getBody(_compilation, _page, request) {
  const url = new URL(request.url);
  const limit = parsePositiveInt(url.searchParams.get("limit"), 8);
  const items = filterCatalog({ limit });
  const summary = computeSummary(items);
  return \`
    <section class="panel">
      <h1>Quarterly Report ${num}</h1>
      <p>Showing \${summary.count} items totaling \${summary.totalDownloads} downloads.</p>
      <fs-table rows="4"></fs-table>
    </section>
  \`;
}
`,
    ]);
  }

  // API routes (10 routes -> exercises getRollupConfigForApiRoutes)
  files.push([
    path.join(apiDir, "health.js"),
    `import { computeSummary } from "../../lib/data.js";

export async function handler() {
  return Response.json({ status: "ok", catalogCount: computeSummary().count });
}
`,
  ]);

  files.push([
    path.join(apiDir, "catalog.js"),
    `import { filterCatalog } from "../../lib/data.js";
import { parsePositiveInt, sanitizeQuery } from "../../lib/validation.js";

export async function handler(request) {
  const url = new URL(request.url);
  const items = filterCatalog({
    query: sanitizeQuery(url.searchParams.get("q")),
    category: sanitizeQuery(url.searchParams.get("category")),
    limit: parsePositiveInt(url.searchParams.get("limit"), 20),
  });
  return Response.json({ count: items.length, items });
}
`,
  ]);

  files.push([
    path.join(apiDir, "search.js"),
    `import { filterCatalog } from "../../lib/data.js";
import { sanitizeQuery, validatePayload } from "../../lib/validation.js";

export async function handler(request) {
  const url = new URL(request.url);
  const query = sanitizeQuery(url.searchParams.get("q"));
  const check = validatePayload({ q: query }, ["q"]);
  if (!check.valid) {
    return Response.json({ error: "Missing query", missing: check.missing }, { status: 400 });
  }
  return Response.json({ results: filterCatalog({ query }) });
}
`,
  ]);

  files.push([
    path.join(apiDir, "metrics.js"),
    `import { computeSummary } from "../../lib/data.js";
import { formatPercent } from "../../lib/format.js";

export async function handler() {
  const summary = computeSummary();
  return Response.json({ ...summary, healthRatio: formatPercent(0.994) });
}
`,
  ]);

  for (let i = 1; i <= 6; i += 1) {
    const num = String(i).padStart(2, "0");
    files.push([
      path.join(apiDir, `reports-${num}.js`),
      `import { computeSummary, filterCatalog } from "../../lib/data.js";
import { parsePositiveInt } from "../../lib/validation.js";

export async function handler(request) {
  const url = new URL(request.url);
  const limit = parsePositiveInt(url.searchParams.get("limit"), ${5 + i});
  const items = filterCatalog({ limit });
  return Response.json({ report: "${num}", summary: computeSummary(items), items });
}
`,
    ]);
  }

  // Static HTML pages referencing components & section CSS (exercises client bundling + optimizeStaticPages)
  for (let i = 1; i <= 20; i += 1) {
    const num = String(i).padStart(2, "0");
    const extraStyle = i % 2 === 0 ? "/styles/catalog.css" : "/styles/dashboard.css";
    const extraScript =
      i % 2 === 0 ? "/components/catalog-client.js" : "/components/dashboard-client.js";
    files.push([
      path.join(docsDir, `guide-${num}.html`),
      `<!doctype html>
<html>
  <head>
    <link rel="stylesheet" href="${extraStyle}" />
    <script type="module" src="${extraScript}"></script>
    <script type="module" src="/components/badge.js"></script>
  </head>
  <body>
    <section class="panel">
      <h1>Documentation Guide ${num}</h1>
      <fs-card title="Guide ${num} Overview" badge="v1">
        <p>Static page ${num} sharing bundled CSS and Web Components with SSR routes.</p>
      </fs-card>
      <fs-badge ratio="0.95"></fs-badge>
    </section>
  </body>
</html>
`,
    ]);
  }

  await writeFilesInBatches(files);

  return {
    cwd: suiteDir,
    outputDir: path.join(suiteDir, "public"),
    synthetic: true,
  };
}

const SUITES: readonly SuiteDefinition[] = [
  {
    id: "markdown-500",
    label: "Markdown (500 pages)",
    description: "500 generated Markdown pages with frontmatter, layout, and plugin-markdown",
    setup: (workRoot, repoRoot) =>
      setupMarkdownSuite(path.join(workRoot, "markdown-500"), repoRoot, 500),
  },
  {
    id: "markdown-1000",
    label: "Markdown (1,000 pages)",
    description: "1,000 generated Markdown pages to measure static build scaling",
    setup: (workRoot, repoRoot) =>
      setupMarkdownSuite(path.join(workRoot, "markdown-1000"), repoRoot, 1000),
  },
  {
    id: "wcc-prerender",
    label: "WCC Prerender + Bundle (100 pages)",
    description: "100 HTML pages with 3 WCC custom elements and shared CSS/JS bundling",
    setup: (workRoot) => setupWccPrerenderSuite(path.join(workRoot, "wcc-prerender"), 100),
  },
  {
    id: "fullstack-ssr",
    label: "Fullstack SSR + API + CSS Bundle",
    description:
      "12 SSR pages, 10 API routes, 20 static pages, 8 Web Components, and multi-file CSS @import bundling",
    setup: (workRoot) => setupFullstackSsrSuite(path.join(workRoot, "fullstack-ssr")),
  },
  {
    id: "www",
    label: "www site",
    description: "Real-world Greenwood docs site build (GraphQL, PostCSS, Markdown, Puppeteer)",
    setup: async (_workRoot, repoRoot) => ({
      cwd: path.join(repoRoot, "www"),
      outputDir: path.join(repoRoot, "www", "public"),
      synthetic: false,
    }),
  },
];

function resolveSuites(suiteFilter?: readonly string[]): readonly SuiteDefinition[] {
  if (!suiteFilter || suiteFilter.length === 0) {
    return SUITES;
  }

  const wanted = new Set(
    suiteFilter
      .flatMap((entry) => entry.split(","))
      .map((entry) => entry.trim())
      .filter(Boolean),
  );

  const selected = SUITES.filter((suite) => wanted.has(suite.id));
  const unknown = [...wanted].filter((id) => !SUITES.some((suite) => suite.id === id));

  if (unknown.length > 0) {
    const valid = SUITES.map((suite) => suite.id).join(", ");
    throw new Error(`Unknown benchmark suite(s): ${unknown.join(", ")}. Available: ${valid}`);
  }

  return selected;
}

export { SUITES, resolveSuites };
