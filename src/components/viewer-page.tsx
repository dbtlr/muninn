import type { FC } from 'hono/jsx';

import { HTML_SANDBOX_FLAGS, VIEWER_FRAME_QUERY } from '../artifacts/html-sandbox.js';
import type { Artifact } from '../artifacts/types.js';
import { formatDate } from '../format-date.js';
import { kindOf } from '../index-view.js';
import { Brand } from './brand.js';
import { focusRing } from './controls.js';
import { projectHref } from './gallery.js';
import type { ReadingContent } from './reading-document.js';
import { ReadingDocument } from './reading-document.js';

// A fixed build-time path, like ReadingDocument's highlight and mermaid entries.
const VIEWER_SCRIPT_SRC = '/assets/viewer.js';

// A Markdown or text artifact comes with the content it reads as; the viewer
// shows every other kind from its own link.
type ViewerPageProps = {
  artifact: Pick<Artifact, 'createdAt' | 'description' | 'id' | 'mediaType' | 'project' | 'title'>;
  content?: ReadingContent;
};

// Every control is a 36px target, 42px on phones, as in the gallery header.
const target = 'size-[42px] sm:size-9';
const action = `grid ${target} shrink-0 place-items-center rounded-md text-raven-body hover:bg-raven-frame hover:text-raven-ink dark:text-raven-night-body dark:hover:bg-raven-night-frame dark:hover:text-raven-title ${focusRing}`;
const separator = 'text-raven-meta dark:text-raven-night-meta';

type IconName = 'close' | 'download' | 'fit' | 'open' | 'zoom';

// 16px line icons drawn in the current text color.
const ICON_PATHS: Record<IconName, string> = {
  close: 'M6 6l12 12M18 6L6 18',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  fit: 'M16 16l4 4M8.5 11h5',
  open: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  zoom: 'M16 16l4 4M8.5 11h5M11 8.5v5',
};

const Icon: FC<{ hidden?: boolean; name: IconName }> = ({ hidden = false, name }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    hidden={hidden}
    data-icon={name}
    class="size-4 fill-none stroke-current stroke-[1.8] [stroke-linecap:round] [stroke-linejoin:round]"
  >
    {name === 'zoom' || name === 'fit' ? <circle cx="11" cy="11" r="6.5" /> : null}
    <path d={ICON_PATHS[name]} />
  </svg>
);

// The frame-tone stage both kinds share. The artifact sits on it, inset, with
// a 1px rule, so its edge shows against the bar and the stage by day and
// after dark, whatever the artifact's own background.
const stage =
  'relative flex min-h-0 flex-1 overflow-auto bg-raven-frame p-4 sm:p-6 dark:bg-raven-night-stage';
const sheetRule = 'ring-1 ring-raven-rule dark:ring-raven-night-rule';

const ImageStage: FC<{ alt: string; src: string }> = ({ alt, src }) => (
  <main data-viewer-stage class={stage}>
    <img
      src={src}
      alt={alt}
      data-viewer-image
      class={`m-auto block max-h-full max-w-full shrink-0 ${sheetRule}`}
    />
    <p
      data-viewer-loading
      hidden
      class="absolute inset-0 m-auto h-fit text-center text-sm text-raven-meta dark:text-raven-night-meta"
    >
      Loading the image…
    </p>
    <p
      data-viewer-failed
      hidden
      class="absolute inset-0 m-auto h-fit max-w-sm px-4 text-center text-[15px] text-raven-body dark:text-raven-night-body"
    >
      This image didn’t load. Open the original or download the file to try again.
    </p>
  </main>
);

// A PDF or HTML page fills the stage as a sheet. The frame loads /a/:id, the
// same response the raw link serves. An HTML frame asks for it with its links
// turned off (see withLinksDisabled), and also carries the sandbox that
// response sets, so the frame grants nothing the header does not. A PDF
// frame has no sandbox: browsers refuse to show a PDF in a sandboxed frame,
// and the PDF response is frameable at its raw link already. The sheet is
// white, as a page with no background of its own shows at its raw link.
const PageStage: FC<{ sandbox: string | undefined; src: string; title: string }> = ({
  sandbox,
  src,
  title,
}) => (
  <main data-viewer-stage class={stage}>
    <iframe
      src={src}
      title={title}
      sandbox={sandbox}
      class={`block min-w-0 flex-1 self-stretch border-0 bg-white ${sheetRule}`}
    />
  </main>
);

// A Markdown or text artifact is read on the page itself, not in a frame: the
// same reading page as its own link, on paper below the bar, scrolling as one
// document. It runs no artifact script; its markup is the app's rendering.
const ReadingStage: FC<
  Required<Pick<ViewerPageProps, 'content'>> & Pick<ViewerPageProps, 'artifact'>
> = ({ artifact, content }) => (
  <main data-viewer-stage class="min-h-0 flex-1 overflow-auto bg-raven-paper dark:bg-raven-night">
    <ReadingDocument artifact={artifact} content={content} />
  </main>
);

// The in-app viewer: one thin bar of breadcrumbs and actions above the
// artifact. Every crumb and action is a plain link, so the page works without
// its script. The script (client/viewer.ts) adds Esc and a Close that goes
// back to the gallery it came from, and for an image the actual-size toggle,
// its dimensions, and the loading and failed states.
//
// The viewer adds no access. An image, PDF, or HTML page loads from its own
// link, /a/:id, exactly as it would on its own: an SVG shown through <img>
// never runs its scripts, and a PDF or HTML page is a frame of that response.
// Markdown and text show the same rendering their own link shows.
export const ViewerPage: FC<ViewerPageProps> = ({ artifact, content }) => {
  const board = projectHref(artifact.project);
  const original = `/a/${artifact.id}`;
  const kind = kindOf(artifact.mediaType);
  const isImage = artifact.mediaType.startsWith('image/');
  const isHtml = artifact.mediaType === 'text/html';
  // An SVG has no fixed pixel size to report, and a page has none at all.
  const hasPixelSize = isImage && artifact.mediaType !== 'image/svg+xml';

  let artifactStage;
  if (content !== undefined) {
    artifactStage = <ReadingStage artifact={artifact} content={content} />;
  } else if (isImage) {
    artifactStage = <ImageStage alt={artifact.title} src={original} />;
  } else {
    artifactStage = (
      <PageStage
        sandbox={isHtml ? HTML_SANDBOX_FLAGS : undefined}
        src={isHtml ? `${original}?${VIEWER_FRAME_QUERY}` : original}
        title={artifact.title}
      />
    );
  }

  return (
    <>
      <header class="flex h-[50px] shrink-0 items-center gap-2.5 border-b border-raven-rule bg-raven-paper pr-1.5 pl-4 text-sm sm:h-11 sm:gap-4 dark:border-raven-night-rule dark:bg-raven-night">
        <nav aria-label="Breadcrumb" class="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-[9px]">
          <Brand
            element="a"
            iconOnly
            class={`${target} -mx-[9px] rounded-md sm:-mx-1.5 ${focusRing}`}
          />
          <span aria-hidden="true" class={separator}>
            /
          </span>
          <a
            href={board}
            title={artifact.project}
            class={`min-w-0 truncate leading-[42px] font-semibold text-raven-link hover:underline sm:max-w-64 sm:shrink-0 sm:leading-9 dark:text-raven-violet ${focusRing}`}
          >
            {artifact.project}
          </a>
          <span aria-hidden="true" class={`hidden sm:inline ${separator}`}>
            /
          </span>
          <span
            aria-current="page"
            title={artifact.title}
            class="hidden min-w-0 flex-1 truncate font-semibold text-raven-ink sm:block dark:text-raven-title"
          >
            {artifact.title}
          </span>
        </nav>
        <p class="hidden items-baseline gap-2.5 text-[13px] whitespace-nowrap text-raven-meta tabular-nums sm:flex dark:text-raven-night-meta">
          <span class="font-mono text-xs">{kind}</span>
          {hasPixelSize ? <span data-viewer-size hidden /> : null}
          <span>{formatDate(artifact.createdAt, 'short')}</span>
        </p>
        <div class="flex shrink-0 items-center sm:gap-0.5">
          {isImage ? (
            <button
              type="button"
              data-viewer-zoom
              hidden
              aria-pressed="false"
              aria-label="Actual size"
              title="Actual size"
              class={`cursor-pointer ${action}`}
            >
              <Icon name="zoom" />
              <Icon name="fit" hidden />
            </button>
          ) : null}
          <a href={original} aria-label="Open original" title="Open original" class={action}>
            <Icon name="open" />
          </a>
          <a
            href={`${original}/download`}
            download
            aria-label="Download"
            title="Download"
            class={action}
          >
            <Icon name="download" />
          </a>
          <span aria-hidden="true" class="mx-1 h-5 w-px bg-raven-rule dark:bg-raven-night-rule" />
          <a
            href={board}
            data-viewer-close
            aria-label="Close and return to the board"
            title="Close (Esc)"
            class={action}
          >
            <Icon name="close" />
          </a>
        </div>
      </header>
      {artifactStage}
      <script src={VIEWER_SCRIPT_SRC} type="module" />
    </>
  );
};
