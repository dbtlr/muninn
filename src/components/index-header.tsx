import type { FC } from 'hono/jsx';

import type { CountedProject, IndexView } from '../index-view.js';
import { Brand } from './brand.js';
import { focusRing, tapTarget } from './controls.js';
import { projectHref } from './gallery.js';

type IndexHeaderProps = {
  // Where the kind links point: `/` on the home page, `/p/:project` on a
  // project page, so a kind filter stays inside the project.
  basePath: string;
  // The project a project page is scoped to; undefined on the home page.
  current?: string;
  // Every project with its count, for the selector, regardless of scope.
  projects: CountedProject[];
  // True when owner auth is on, so the page was served to a session: shows
  // the API keys link and the Log out form. The New secret link shows
  // either way.
  showLogOut?: boolean;
  // Kind counts and the active kind come from the page's own (scoped) view.
  view: IndexView;
};

// Every control is a 36px target, 42px on phones, where the rows wrap.
const target = 'leading-[42px] sm:leading-9';
const count = 'ml-1.5 text-xs text-raven-meta tabular-nums dark:text-raven-night-meta';
const kindLink = `${target} ${focusRing} text-raven-body hover:text-raven-ink dark:text-raven-night-body dark:hover:text-raven-title`;
// The active filter is violet and underlined, with the underline at the same
// place under the label at every target height.
const kindLinkOn = `${target} ${focusRing} relative font-semibold text-raven-link after:absolute after:inset-x-0 after:bottom-1 after:h-0.5 after:bg-current sm:after:bottom-px dark:text-raven-violet`;
const action = `${target} ${focusRing} text-raven-meta hover:text-raven-ink dark:text-raven-night-meta dark:hover:text-raven-title`;
// On desktop, let the filters wrap inside their group so the divider
// stays between the filters and the account actions.
const group = 'flex flex-wrap items-baseline gap-x-[17px] sm:gap-x-[15px] gallery-row:gap-x-5';
// A full target. Its one grid row sits centered in the target, with the name
// and count on one baseline. The name's column can shrink, so an unbroken
// project name truncates inside its menu column while the count stays
// visible.
const menuLink = `grid ${tapTarget} grid-cols-[minmax(0,max-content)_auto] content-center items-baseline break-inside-avoid ${focusRing} text-raven-body hover:text-raven-ink dark:text-raven-night-body dark:hover:text-raven-title`;
const menuName = 'min-w-0 truncate';
const menuCount = `shrink-0 ${count}`;

function artifactsLabel(total: number): string {
  return total === 1 ? '1 artifact' : `${String(total)} artifacts`;
}

// One header bar that carries the navigation: the Muninn mark, a project
// selector, the kind links, the count, and the owner's actions. The
// selector is a plain <details> element, so it opens without any script,
// and every link in it is a server-rendered anchor.
//
// Narrow screens: the bar and the kind links both wrap rather than squash,
// nothing breaks inside a word, a long project name truncates but keeps its
// caret, and the open menu is anchored to the header's own box (not the
// selector), so it can never extend past the viewport.
export const IndexHeader: FC<IndexHeaderProps> = ({
  basePath,
  current,
  projects,
  showLogOut = false,
  view,
}) => (
  <header class="relative border-b border-raven-rule whitespace-nowrap gallery-row:flex gallery-row:min-h-[74px] gallery-row:items-center gallery-row:justify-between gallery-row:gap-x-3 gallery-row:py-3 dark:border-raven-night-rule">
    <div class="flex min-h-[58px] min-w-0 items-center gap-4 sm:gap-[27px] gallery-row:min-h-0">
      <Brand element="a" class={`shrink-0 ${focusRing}`} />
      <details class="min-w-0">
        <summary
          class={`flex max-w-64 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold tracking-[-.25px] text-raven-ink select-none sm:text-base dark:text-raven-title [&::-webkit-details-marker]:hidden ${target} ${focusRing}`}
        >
          <span class="min-w-0 truncate">{current ?? 'All projects'}</span>
          <span
            aria-hidden="true"
            class="shrink-0 border-x-4 border-t-[5px] border-x-transparent border-t-raven-meta dark:border-t-raven-night-meta"
          />
        </summary>
        <div class="absolute top-full left-0 z-10 mt-1 w-full max-w-[600px] columns-2 gap-x-8 border border-raven-rule bg-white px-4 py-[7px] shadow-lg sm:py-2.5 sm:columns-3 dark:border-raven-night-rule dark:bg-raven-night-frame dark:shadow-black/50">
          <a href="/" class={menuLink}>
            <span class={menuName}>All projects</span>
            <span class={menuCount}>
              {projects.reduce((sum, project) => sum + project.count, 0)}
            </span>
          </a>
          {projects.map((project) => (
            <a key={project.name} href={projectHref(project.name)} class={menuLink}>
              <span class={menuName}>{project.name}</span>
              <span class={menuCount}>{project.count}</span>
            </a>
          ))}
        </div>
      </details>
    </div>
    <nav class="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-[3px] pb-1 text-sm sm:pb-2 gallery-row:flex-nowrap gallery-row:items-center gallery-row:pb-0 gallery-row:text-[15px]">
      <div class={`${group} w-full gap-y-[3px] sm:w-auto`}>
        <a
          href={basePath}
          class={view.kind === undefined ? kindLinkOn : kindLink}
          aria-current={view.kind === undefined ? 'page' : undefined}
        >
          All kinds
        </a>
        {view.kinds.map((entry) => (
          <a
            key={entry.kind}
            href={`${basePath}?kind=${entry.kind}`}
            class={view.kind === entry.kind ? kindLinkOn : kindLink}
            aria-current={view.kind === entry.kind ? 'page' : undefined}
          >
            <span>{entry.kind}</span>
            <span class={count}>{entry.count}</span>
          </a>
        ))}
        <span
          class={`ml-auto text-[13px] text-raven-meta tabular-nums sm:ml-0 dark:text-raven-night-meta ${target}`}
        >
          {artifactsLabel(view.total)}
        </span>
      </div>
      <div
        class={`${group} gallery-row:shrink-0 gallery-row:border-l gallery-row:border-raven-rule gallery-row:pl-5 dark:gallery-row:border-raven-night-rule`}
      >
        <a href="/secrets/new" class={action}>
          New secret
        </a>
        {showLogOut ? (
          <a href="/keys" class={action}>
            API keys
          </a>
        ) : null}
        {showLogOut ? (
          <form method="post" action="/logout">
            <button type="submit" class={`cursor-pointer ${action}`}>
              Log out
            </button>
          </form>
        ) : null}
      </div>
    </nav>
  </header>
);
