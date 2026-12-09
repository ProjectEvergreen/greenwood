export async function getStaticPaths() {
  return [{ params: { slug: "plain" } }, { params: { slug: "c#" } }];
}

export async function getBody(compilation, page, request, params) {
  return `<h2>${params.slug}</h2>`;
}
