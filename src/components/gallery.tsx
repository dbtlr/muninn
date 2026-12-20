import type { FC } from 'hono/jsx';

import type { Artifact } from '../data/store.js';
import { formatDate } from '../format-date.js';
import { kindOf } from '../index-view.js';
import { THUMBNAIL_HEIGHT, THUMBNAIL_WIDTH } from '../thumbnails/placeholder.js';
import { focusRing, tapTarget } from './controls.js';

export function projectHref(project: string): string {
  return `/p/${encodeURIComponent(project)}`;
}

// The project in an artifact's metadata row, on a gallery card and a reading
// page. It is a full target, with its text centered in it. The negative
// margins let the target reach into the space above and below the row, so
// the row keeps its height and never covers the link above it.
export const projectLink = `inline-flex ${tapTarget} -my-1.5 items-center font-semibold text-raven-link hover:underline dark:text-raven-violet ${focusRing}`;

// Every card opens the in-app viewer. The draft's own link, /a/:id, stays
// the address that identifies it; the viewer offers it as Open original.
function artifactHref(artifact: Pick<Artifact, 'id'>): string {
  return `/view/${artifact.id}`;
}

type GalleryProps = { artifacts: Artifact[]; emptyMessage: string };

// The card grid shared by the home page and /p/:project. The store already
// returns newest-first; this renders order as given. The thumbnail is always
// an <img> pointing at /a/:id/thumb, which answers with a drawn placeholder
// until a rendered preview exists, so the markup never has to know which.
//
// Previews are mostly pure-black or pure-white pages, so they are drawn at
// 86% opacity inside a hairline frame: black lifts toward the page tone and
// white loses its glare, and the card comes to full strength on hover.
export const ArtifactGallery: FC<GalleryProps> = ({ artifacts, emptyMessage }) => {
  if (artifacts.length === 0) {
    return (
      <p class="mt-8 wrap-anywhere text-raven-body dark:text-raven-night-body">{emptyMessage}</p>
    );
  }

  return (
    <ul class="grid grid-cols-1 gap-x-9 gap-y-12 py-6 sm:grid-cols-2 lg:grid-cols-3">
      {artifacts.map((artifact) => (
        <li key={artifact.id} class="group wrap-anywhere">
          <a href={artifactHref(artifact)} class={`block ${focusRing}`}>
            <span class="block overflow-hidden rounded-md border border-raven-rule bg-raven-frame dark:border-raven-night-rule dark:bg-raven-night-frame">
              <img
                src={`/a/${artifact.id}/thumb`}
                alt=""
                loading="lazy"
                width={THUMBNAIL_WIDTH}
                height={THUMBNAIL_HEIGHT}
                class="block aspect-[16/10] w-full object-cover object-top opacity-[.86] transition-opacity group-hover:opacity-100"
              />
            </span>
            <span class="mt-3.5 block text-[17px] leading-snug font-semibold tracking-[-.2px] text-raven-ink group-hover:underline dark:text-raven-title">
              {artifact.title}
            </span>
          </a>
          <p class="mt-1.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-[13px] text-raven-meta dark:text-raven-night-meta">
            <a href={projectHref(artifact.project)} class={projectLink}>
              {artifact.project}
            </a>
            <span class="font-mono text-xs whitespace-nowrap">{kindOf(artifact.mediaType)}</span>
            <span class="tabular-nums whitespace-nowrap">
              {formatDate(artifact.createdAt, 'short')}
            </span>
            {artifact.collection !== undefined && <span>{artifact.collection}</span>}
          </p>
          <p class="mt-2 line-clamp-2 text-[15px] leading-normal text-raven-body dark:text-raven-night-body">
            {artifact.description}
          </p>
        </li>
      ))}
    </ul>
  );
};

// A gallery with nothing in it yet: the raven, drawn for the color scheme in
// use, and what to do next. Misses from a project or kind filter keep their
// own plain message instead.
export const FirstArtifactPrompt: FC = () => (
  <div class="flex flex-col items-center justify-center gap-[22px] px-[22px] pt-[53px] pb-[72px] text-center sm:flex-row sm:text-left">
    <picture class="shrink-0">
      <source srcset="/assets/raven-empty-dark.svg" media="(prefers-color-scheme: dark)" />
      <img
        src="/assets/raven-empty.svg"
        alt=""
        width={102}
        height={102}
        class="block size-[102px]"
      />
    </picture>
    <div>
      <p class="text-[22px] leading-snug font-semibold text-raven-ink dark:text-raven-title">
        No artifacts yet.
      </p>
      <p class="mx-auto mt-2 max-w-[280px] text-[15px] text-balance text-raven-body sm:max-w-none dark:text-raven-night-body">
        Ask your agent to publish a file to Muninn. You’ll find it here.
      </p>
    </div>
  </div>
);
