import { isMainThread } from "node:worker_threads";

export const isolation = true;

export default class BlogPostPage extends HTMLElement {
  constructor({ params }) {
    super();
    this.slug = params.slug;
  }

  connectedCallback() {
    this.innerHTML = `
      <body>
        <h1>${this.slug}</h1>
        <p>${isMainThread}</p>
      </body>
    `;
  }
}
