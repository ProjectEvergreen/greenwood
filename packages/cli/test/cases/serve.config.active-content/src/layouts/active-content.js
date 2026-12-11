import { getContent } from "@greenwood/cli/src/data/client.js";

export default class ActiveContentLayout extends HTMLElement {
  async connectedCallback() {
    const pages = await getContent();

    this.innerHTML = `
      <html>
        <body>
          <p id="layout-content-count">Pages from layout: ${pages.length}</p>
          <output for="content"></output>
        </body>
      </html>
    `;
  }
}
