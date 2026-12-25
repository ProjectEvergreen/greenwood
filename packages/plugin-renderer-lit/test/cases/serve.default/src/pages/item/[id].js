import { html } from "lit";

const items = [
  {
    id: 1,
    name: "First Item",
  },
  {
    id: 2,
    name: "Second Item",
  },
];

export async function getStaticPaths() {
  return items.map((item) => {
    return {
      params: {
        id: item.id,
      },
    };
  });
}

export async function getStaticParams({ params }) {
  const item = items.find((item) => item.id === params.id);

  return { item };
}

export async function getBody(compilation, request, page, params) {
  return html`<h1>${params.item.name}</h1>`;
}
