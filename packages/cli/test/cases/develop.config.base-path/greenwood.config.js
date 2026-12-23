export default {
  basePath: "/my-path",
  devServer: {
    proxy: {
      "/backend": `http://localhost:${process.env.__GWD_TEST_PROXY_PORT__}`,
      "/posts": "https://jsonplaceholder.typicode.com",
    },
  },
};
