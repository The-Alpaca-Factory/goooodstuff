// Shared src modules read BASE_URL; Vite injects it in the SPA, and the Worker bundle leaves it undefined.
interface ImportMeta {
  readonly env?: { readonly BASE_URL?: string };
}
