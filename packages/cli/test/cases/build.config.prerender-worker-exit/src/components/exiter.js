if (globalThis.process?.exit) {
  process.exit(1);
}

export default class Exiter extends HTMLElement {
  connectedCallback() {
    this.innerHTML = "<p>exiter</p>";
  }
}

customElements.define("x-exiter", Exiter);
