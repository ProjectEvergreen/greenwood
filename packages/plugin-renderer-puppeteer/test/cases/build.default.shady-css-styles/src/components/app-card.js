import "lit/polyfill-support.js";
import { css, html, LitElement } from "lit";

class AppCard extends LitElement {
  static styles = css`
    h2 {
      color: red;
    }
  `;

  render() {
    return html`<h2>This is the card component.</h2>`;
  }
}

customElements.define("app-card", AppCard);
