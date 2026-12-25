export async function getStaticPaths() {
  return ["first-post", "second-post"].map((slug) => ({
    params: { slug },
  }));
}

export async function getBody(compilation, page, request, params) {
  return `<h1>${params.slug}</h1>`;
}
