export async function getStaticPaths() {
  return ["alpha", "costs-$&", "costs-$$", "costs-$`", "q&a", "a b[c]"].map((slug) => ({
    params: { slug },
  }));
}

export async function getBody(compilation, page, request, params) {
  return `<h2>${params.slug}</h2>`;
}
