declare module '*.png' {
  const content: string;
  export default content;
}

declare module '*.jpg' {
  const content: string;
  export default content;
}

declare module '*.webp' {
  const content: string;
  export default content;
}

// Vite's import.meta.glob (used by cards.ts to pick up collectible card art at build time).
interface ImportMeta {
  glob<T = string>(pattern: string, opts: { eager: true; query?: string; import?: string }): Record<string, T>;
}
