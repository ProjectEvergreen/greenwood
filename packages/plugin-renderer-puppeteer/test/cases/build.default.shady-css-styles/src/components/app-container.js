import "lit/polyfill-support.js";
import { html, LitElement } from "lit";

const styles = `
  .container {
    margin: 0 auto;
  }
`;

class AppContainer extends LitElement {
  render() {
    return html`
      <style>
        ${styles}
      </style>
      <div class="container">
        <slot></slot>
      </div>
    `;
  }
}

customElements.define("app-container", AppContainer);
