import type { MediaType } from '../artifacts/media.js';

// What a renderer needs to produce one preview: the artifact's own URL on
// this server, so html is rendered exactly as a visitor sees it, md/txt come
// through the app's own page, and images load with their real headers.
export type ThumbnailTarget = { id: string; mediaType: MediaType; url: string };

export type ThumbnailRenderer = {
  close: () => Promise<void>;
  // Resolves to encoded JPEG bytes, or null when this kind cannot be
  // rendered or the server did not serve the artifact (the gallery then
  // keeps its drawn placeholder).
  render: (target: ThumbnailTarget) => Promise<Uint8Array | null>;
};

// One preview JPEG per artifact, with the look version that drew it (see
// look.ts). A write replaces the previous JPEG in one step, so a reader sees
// the old preview or the new one, never neither. A store may record the
// version in a second step after the JPEG (the filesystem store does), so
// lookVersion can briefly report the previous version.
export type ThumbnailStore = {
  // The stored preview's look version: null when there is no preview, and
  // UNRECORDED_LOOK_VERSION for a preview stored without a record.
  lookVersion: (id: string) => Promise<number | null>;
  read: (id: string) => Promise<Uint8Array | null>;
  // Removes the preview and its version record.
  remove: (id: string) => Promise<void>;
  write: (id: string, bytes: Uint8Array, lookVersion: number) => Promise<void>;
};

// Draws a Markdown artifact's mermaid fences for its preview, in a browser of
// its own with no network path. The Node implementation is
// mermaid-renderer.ts; capture.ts swaps the drawings into the page.
export type MermaidRenderer = {
  close: () => Promise<void>;
  // One SVG per diagram text, in order. An entry is null where Mermaid could
  // not draw that text, and every entry is null while Mermaid rendering is
  // disabled (the bundle or Chromium is missing; reported once). Rejects when
  // the signal aborts, and when the drawing itself fails.
  render: (texts: readonly string[], signal?: AbortSignal) => Promise<(string | null)[]>;
};
