export const inferredObservability = false;

export default class Disabled extends HTMLElement {
  connectedCallback() {
    this.render();
  }

  render() {
    return <p>Inferred observability is disabled.</p>;
  }
}

customElements.define("wcc-disabled", Disabled);
