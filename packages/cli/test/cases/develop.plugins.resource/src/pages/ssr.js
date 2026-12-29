async function getFrontmatter() {
  return { layout: "ssr" };
}

async function getBody() {
  return `
    <h1>SSR</h1>
    <style id="ssr-style">h1::before { content: "__MARK__"; }</style>
    <script id="ssr-content">console.log("__MARK__");</script>
  `;
}

export { getBody, getFrontmatter };
