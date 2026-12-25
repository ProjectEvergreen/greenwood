export default {
  plugins: [
    {
      postcssPlugin: "rename-red",
      Declaration: {
        color: (declaration) => {
          if (declaration.value === "red") {
            declaration.value = "rebeccapurple";
          }
        },
      },
    },
  ],
};
