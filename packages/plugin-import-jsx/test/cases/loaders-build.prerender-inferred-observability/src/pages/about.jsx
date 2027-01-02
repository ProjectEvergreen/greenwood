import "../components/counter.jsx";

export default class AboutPage extends HTMLElement {
  connectedCallback() {
    this.render();
  }

  render() {
    return (
      <>
        <h1>About Page</h1>
        <wcc-counter></wcc-counter>
      </>
    );
  }
}

export function getFrontmatter() {
  return { imports: ['/components/counter.jsx type="module"'] };
}

export const prerender = false;
