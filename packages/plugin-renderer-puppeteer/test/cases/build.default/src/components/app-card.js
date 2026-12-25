const template = document.createElement("template");
template.innerHTML = `
  <style>
    h2 {
      color: red;
    }
  </style>
  <h2>This is the card component.</h2>
`;

class AppCard extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) {
      globalThis.ShadyCSS?.prepareTemplate(template, this.localName);
      this.attachShadow({ mode: "open" }).appendChild(template.content.cloneNode(true));
    }

    globalThis.ShadyCSS?.styleElement(this);
  }
}

customElements.define("app-card", AppCard);
