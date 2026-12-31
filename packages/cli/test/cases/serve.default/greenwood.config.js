export default {
  devServer: {
    proxy: {
      "/backend": `http://localhost:${process.env.__GWD_TEST_PROXY_PORT__}`,
      "/posts": "https://jsonplaceholder.typicode.com",
      "/api": "https://jsonplaceholder.typicode.com",
    },
  },
  port: 8181,
  activeContent: true, // just here to test some of the setup <script> output
};
