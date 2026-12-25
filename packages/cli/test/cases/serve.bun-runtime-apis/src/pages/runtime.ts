import { getRuntimeInfo } from "../services/runtime.ts";

export function getFrontmatter() {
  return {
    title: "Bun Runtime",
  };
}

export default class RuntimePage extends HTMLElement {
  connectedCallback() {
    const runtimeInfo = JSON.stringify(getRuntimeInfo());

    this.innerHTML = `
      <h1>Bun Runtime (SSR)</h1>
      <pre data-runtime-info>${runtimeInfo}</pre>
    `;
  }
}
