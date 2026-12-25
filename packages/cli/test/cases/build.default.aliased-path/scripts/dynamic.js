export async function loadAssets() {
  const { default: theme } = await import("./theme.css", { with: { type: "css" } });
  const { default: data } = await import("./data.json", { with: { type: "json" } });

  return { theme, data };
}
