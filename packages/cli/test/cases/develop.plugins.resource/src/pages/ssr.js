async function getBody() {
  return `
    <h1>SSR</h1>
    <script id="ssr-content">console.log("__MARK__");</script>
  `;
}

export { getBody };
