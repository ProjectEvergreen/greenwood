export default {
  basePath: "/docs",
  plugins: [
    // Simulate a CSS preprocessor that adds a shared theme before bundling (like a plugin might).
    // Greenwood should resolve the added import relative to main.css and
    // include both the theme and the original page styles in the same bundle.
    {
      type: "resource",
      name: "plugin-theme",
      provider: () => ({
        shouldPreIntercept(url) {
          return url.pathname.endsWith("/styles/main.css");
        },
        async preIntercept(url, request, response) {
          const css = await response.text();

          return new Response(`@import "./theme.css";\n${css}`, { headers: response.headers });
        },
      }),
    },
  ],
};
