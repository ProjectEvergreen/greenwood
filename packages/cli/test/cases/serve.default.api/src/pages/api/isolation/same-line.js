const start = 0; export const isolation = true;

let count = start;

export async function handler() {
  count += 1;

  return new Response(String(count));
}
