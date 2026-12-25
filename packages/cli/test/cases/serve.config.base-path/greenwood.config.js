export default {
  basePath: "/my-path",
  staticRouter: true,
  devServer: {
    proxy: {
      "/backend": `http://localhost:${process.env.__GWD_TEST_PROXY_PORT__}`,
      "/posts": "https://jsonplaceholder.typicode.com",
    },
  },
  plugins: [
    {
      type: "source",
      name: "source-plugin-artists",
      provider: () => {
        return async function () {
          return [
            {
              title: "Artist One",
              label: "Artist One",
              route: "/artists/one/",
              body: "<h1>Artist One</h1>",
            },
          ];
        };
      },
    },
  ],
};
