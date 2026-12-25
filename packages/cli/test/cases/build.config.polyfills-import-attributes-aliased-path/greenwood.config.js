// The test links src/linked to ../linked to model an app sharing code outside src/.
// This plugin lets the app override the shared script's default stylesheet with its own.
export default {
  plugins: [
    {
      type: "resource",
      name: "linked-theme",
      provider: () => ({
        shouldResolve(url) {
          return url.pathname.endsWith("/linked/theme.css");
        },
        resolve(url) {
          return new Request(new URL(`./src/banner.css${url.search}`, import.meta.url));
        },
      }),
    },
  ],
  polyfills: {
    importAttributes: ["css", "json"],
  },
};
