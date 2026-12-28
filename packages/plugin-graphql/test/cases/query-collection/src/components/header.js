import client from "@greenwood/plugin-graphql/src/core/client.js";
import CollectionQuery from "@greenwood/plugin-graphql/src/queries/collection.gql";

class HeaderComponent extends HTMLElement {
  constructor() {
    super();
    this.navigation = [];
  }

  async connectedCallback() {
    const response = await client.query({
      query: CollectionQuery,
      variables: {
        name: "navigation",
      },
    });

    this.navigation = response.data.collection;
    this.render();
  }

  render() {
    const { navigation } = this;

    this.innerHTML = `
      <header class="header">
        <nav>
          <ul>
            ${navigation
              .map((item) => {
                return `
                <li>
                  <a href="${item.route}" title="Click to visit the ${item.label} page"
                    >${item.label}</a
                  >
                </li>
              `;
              })
              .join("")}
          </ul>
        </nav>
      </header>
    `;
  }
}

customElements.define("app-header", HeaderComponent);
