import "../components/card.ts";
import { getArtists } from "../services/artists.ts";

export const prerender = true;

export default class UsersPage extends HTMLElement {
  connectedCallback() {
    const { name, imageUrl } = getArtists()[0];

    this.innerHTML = `
      <h1>Users</h1>
      <artist-card title="${name}" thumbnail="${imageUrl}"></artist-card>
    `;
  }
}
