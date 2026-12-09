export const staticExport = true;

export default class SalePage extends HTMLElement {
  connectedCallback() {
    this.innerHTML = "<h1>Static sale product</h1>";
  }
}
