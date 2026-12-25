export async function getStaticPaths() {
  return ["café", "100%", "plain", "c#"].map((slug) => ({ params: { slug } }));
}

export async function getBody(compilation, page, request, params) {
  return `<h2>${params.slug}</h2>`;
}
