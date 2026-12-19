import { raw } from 'hono/html';
import type { FC } from 'hono/jsx';

import type { Artifact } from '../artifacts/types.js';
import { formatDate } from '../format-date.js';
import { kindOf } from '../index-view.js';
import type { RenderedMarkdown } from '../markdown.js';
import { focusRing } from './controls.js';
import { projectHref } from './gallery.js';

// Fixed filenames the vite config gives the client entries (see
// vite.config.ts's `entryFileNames`): static paths, like Layout's own
// STYLESHEET_HREF, not something read from a Vite manifest at request time.
const HIGHLIGHT_SCRIPT_SRC = '/assets/highlight.js';
const MERMAID_SCRIPT_SRC = '/assets/mermaid.js';

// What a reading page shows below its header. A Markdown artifact arrives as
// its stored rendering (see ArtifactService.getRenderedMarkdown), so this
// page never parses Markdown. A text artifact arrives as its text.
export type ReadingContent = { rendered: RenderedMarkdown } | { text: string };

type ReadingDocumentProps = {
  artifact: Pick<Artifact, 'createdAt' | 'description' | 'mediaType' | 'project' | 'title'>;
  content: ReadingContent;
};

// The serif reading column holds about 75 characters a line. A text
// artifact's column is wider, so 80-column text keeps its line breaks.
const proseMeasure = 'max-w-[40rem]';
const textMeasure = 'max-w-[50rem]';
const pagePadding = 'px-5 pt-7 pb-12 reading-wide:px-10 reading-wide:pt-13 reading-wide:pb-18';

const DocumentHeader: FC<Pick<ReadingDocumentProps, 'artifact'>> = ({ artifact }) => (
  <header class={proseMeasure}>
    <h1 class="text-[27px] leading-tight font-semibold tracking-[-.5px] text-balance wrap-anywhere text-raven-ink reading-wide:text-[34px] reading-wide:tracking-[-.6px] dark:text-raven-title">
      {artifact.title}
    </h1>
    <p class="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[13px] text-raven-meta tabular-nums dark:text-raven-night-meta">
      <a
        href={projectHref(artifact.project)}
        class={`font-semibold text-raven-link hover:underline dark:text-raven-violet ${focusRing}`}
      >
        {artifact.project}
      </a>
      <span class="font-mono text-xs">{kindOf(artifact.mediaType)}</span>
      <span>{formatDate(artifact.createdAt, 'short')}</span>
    </p>
    {artifact.description === '' ? null : (
      <p class="reading-standfirst mt-2.5 text-raven-body dark:text-raven-night-body">
        {artifact.description}
      </p>
    )}
  </header>
);

// A Markdown or text artifact as a page of its own: the Raven ink reading
// view, shared by the draft's own link (/a/:id) and the viewer, which puts
// the same page below its bar. A document with a table of contents keeps it
// in a sticky side column on a wide screen, and folds it above the text on a
// narrow one; both copies come from the same stored markup. The prose and
// contents styles are in client/styles.css, because the rendered Markdown
// is plain markup with no classes of its own.
export const ReadingDocument: FC<ReadingDocumentProps> = ({ artifact, content }) => {
  if ('text' in content) {
    return (
      <article class={`mx-auto ${textMeasure} ${pagePadding}`}>
        <DocumentHeader artifact={artifact} />
        <pre class="reading-text mt-7 reading-wide:mt-8">{content.text}</pre>
      </article>
    );
  }

  const { rendered } = content;
  // `rendered.html` and `rendered.toc` come only from markdown.ts's
  // markdown-it pipeline (html: false, so no raw HTML from the artifact
  // survives into them), never from artifact.content directly. These are
  // the one spot in the app that injects markup instead of escaping it.
  const prose = <div class="reading-prose mt-7 reading-wide:mt-8">{raw(rendered.html)}</div>;
  // Each script tag appears only when markdown.ts's token scan found
  // something in this document for it to do, so most pages stay script-free.
  const scripts = (
    <>
      {rendered.hasHighlightableCode ? <script src={HIGHLIGHT_SCRIPT_SRC} type="module" /> : null}
      {rendered.hasMermaid ? <script src={MERMAID_SCRIPT_SRC} type="module" /> : null}
    </>
  );

  if (rendered.toc === undefined) {
    return (
      <article class={`mx-auto ${proseMeasure} ${pagePadding}`}>
        <DocumentHeader artifact={artifact} />
        {prose}
        {scripts}
      </article>
    );
  }

  return (
    <div
      class={`grid grid-cols-[minmax(0,40rem)] justify-center gap-14 reading-wide:grid-cols-[minmax(0,13rem)_minmax(0,40rem)] ${pagePadding}`}
    >
      <aside class="reading-rail hidden reading-wide:block">
        <p class="mt-1.5 mb-0.5 text-[13px] font-semibold text-raven-meta dark:text-raven-night-meta">
          On this page
        </p>
        {raw(rendered.toc)}
      </aside>
      <article class="min-w-0">
        <DocumentHeader artifact={artifact} />
        <details class="reading-fold mt-5 reading-wide:hidden">
          <summary class={focusRing}>On this page</summary>
          {raw(rendered.toc)}
        </details>
        {prose}
        {scripts}
      </article>
    </div>
  );
};
