import client from "@greenwood/plugin-graphql/src/core/client.js";
import ChildrenQuery from "@greenwood/plugin-graphql/src/queries/children.gql";

class PostsListTemplate extends HTMLElement {
  constructor() {
    super();
    this.posts = [];
  }

  async connectedCallback() {
    const response = await client.query({
      query: ChildrenQuery,
      variables: {
        parent: "/blog",
      },
    });

    this.posts = response.data.children;
    this.render();
  }

  render() {
    const { posts } = this;

    this.innerHTML = `
      <h1>My Posts</h1>

      <div class="posts">
        <ul>
          ${posts
            .map((post) => {
              return `
              <li>
                <a href="${post.route}" title="Click to read my ${post.title} blog post"
                  >${post.title} Post</a
                >
              </li>
            `;
            })
            .join("")}
        </ul>
      </div>
    `;
  }
}

customElements.define("posts-list", PostsListTemplate);
