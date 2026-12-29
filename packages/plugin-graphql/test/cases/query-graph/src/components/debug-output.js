import client from "@greenwood/plugin-graphql/src/core/client.js";
import GraphQuery from "@greenwood/plugin-graphql/src/queries/graph.gql";

class DebugOutputComponent extends HTMLElement {
  constructor() {
    super();
    this.pages = [];
  }

  async connectedCallback() {
    const response = await client.query({
      query: GraphQuery,
    });

    this.pages = response.data.graph;
    this.render();
  }

  render() {
    const { pages } = this;

    this.innerHTML = `
      <h1>My Posts</h1>

      <div class="pages">
        <ul>
          ${pages
            .map((page) => {
              return ` <li>${page.label}</li> `;
            })
            .join("")}
        </ul>
      </div>
    `;
  }
}

customElements.define("debug-output", DebugOutputComponent);
