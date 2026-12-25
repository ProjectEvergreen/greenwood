export const staticExport = true;

export default class SaleStoryPage extends HTMLElement {
  connectedCallback() {
    this.innerHTML = "<h1>Static sale story</h1>";
  }
}
