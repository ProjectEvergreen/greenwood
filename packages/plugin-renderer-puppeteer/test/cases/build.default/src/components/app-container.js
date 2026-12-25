const template = document.createElement("template");
// An unresolved template binding produces a scoped stylesheet with no CSS rules.
template.innerHTML = `
  <style>{{styles}}</style>
  <div class="container">
    <slot></slot>
  </div>
`;

class AppContainer extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) {
      globalThis.ShadyCSS?.prepareTemplate(template, this.localName);
      this.attachShadow({ mode: "open" }).appendChild(template.content.cloneNode(true));
    }

    globalThis.ShadyCSS?.styleElement(this);
  }
}

customElements.define("app-container", AppContainer);
