export const isolation = false; // export const isolation = true;

let count = 0;

export async function handler() {
  count += 1;

  return new Response(String(count));
}
