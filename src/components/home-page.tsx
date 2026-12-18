import type { FC } from 'hono/jsx';

import type { IndexView } from '../index-view.js';
import { ArtifactGallery, FirstArtifactPrompt } from './gallery.js';
import { IndexHeader } from './index-header.js';

type HomePageProps = { showLogOut?: boolean; view: IndexView };

// With artifacts stored, an empty grid means the active kind filter
// excluded everything.
function emptyMessage(view: IndexView): string {
  return view.kind === undefined ? 'No artifacts yet.' : `No ${view.kind} artifacts yet.`;
}

// Nothing shared yet gets the illustrated prompt, whatever the filter.
export const HomePage: FC<HomePageProps> = ({ showLogOut = false, view }) => (
  <main>
    <IndexHeader basePath="/" projects={view.projects} showLogOut={showLogOut} view={view} />
    {view.total === 0 ? (
      <FirstArtifactPrompt />
    ) : (
      <ArtifactGallery artifacts={view.items} emptyMessage={emptyMessage(view)} />
    )}
  </main>
);
