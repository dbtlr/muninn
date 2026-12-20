import { mediaDefinition } from '../artifacts/media.js';
import type { MediaType, RenderingMode } from '../artifacts/media.js';

// The look version of each preview kind. Each stored preview records the
// version that drew it, and catch-up on both runtimes redraws a preview whose
// record differs from this table (docs/rendering.md#refresh-previews-after-a-look-change).
// Increase a kind's version in the same change that alters how its preview
// looks: its page, its styles, or the capture. Increase every version to
// redraw every preview.
export const PREVIEW_LOOK_VERSIONS: Readonly<Record<RenderingMode, number>> = {
  binary: 1,
  html: 1,
  // 2: the Raven ink reading view (ART-112).
  // 3: Mermaid 13 diagrams (ART-124).
  markdown: 3,
  text: 2,
};

// The version a stored preview counts as when it has no record: every
// preview stored before look versions existed.
export const UNRECORDED_LOOK_VERSION = 1;

// The version a preview of this media type is drawn with today.
export function currentLookVersion(mediaType: MediaType): number {
  return PREVIEW_LOOK_VERSIONS[mediaDefinition(mediaType).renderingMode];
}

// Whether a stored preview needs drawing: it is missing (null), or its
// recorded version is not the current one. Differs, not older, so a
// rolled-back version redraws previews in the look the code now draws.
export function needsDrawing(stored: number | null, mediaType: MediaType): boolean {
  return stored !== currentLookVersion(mediaType);
}
