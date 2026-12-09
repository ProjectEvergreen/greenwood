export default class ProductPage extends HTMLElement {
  id: string;

  constructor({ params }: { params: { id: string } }) {
    super();
    this.id = params.id;
  }

  connectedCallback() {
    this.innerHTML = `<h1>Product: ${this.id}</h1>`;
  }
}
