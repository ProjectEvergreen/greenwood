const products = [
  {
    id: 1,
    name: "alpha",
  },
  {
    id: 2,
    name: "beta",
  },
];

export async function getStaticPaths() {
  return products.map((product) => {
    return {
      params: {
        id: product.id,
        name: product.name,
      },
    };
  });
}

export async function getStaticParams({ params }) {
  const product = products.find((product) => product.id === params.id);

  return { product };
}

export async function getBody(compilation, request, page, params) {
  return `<h1>${params.product.name}</h1>`;
}
