import type { FC } from 'hono/jsx';

// "Muninn" in Barlow Condensed Bold, outlined (the same path as
// docs/muninn-banner.svg#muninn), so the wordmark needs no web font.
const WORDMARK_PATH =
  'M65.2 -120.4H85.1Q86 -120.4 86.6 -119.8Q87.2 -119.2 87.2 -118.3V-2.1Q87.2 -1.2 86.6 -0.6Q86 0 85.1 0H65Q64.2 0 63.6 -0.6Q63 -1.2 63 -2.1V-79.3Q63 -80 62.6 -80Q62.3 -80 61.9 -79.5L48.5 -55.7Q47.6 -54.4 47.1 -54.4Q46.6 -54.4 45.8 -55.7L32.3 -79.5Q32 -80 31.6 -80Q31.3 -80 31.3 -79.3V-2.1Q31.3 -1.2 30.7 -0.6Q30.1 0 29.2 0H9.1Q8.3 0 7.7 -0.6Q7.1 -1.2 7.1 -2.1V-118.3Q7.1 -119.2 7.7 -119.8Q8.3 -120.4 9.1 -120.4H28.9Q30.6 -120.4 31.5 -119L46.8 -91.7Q47.3 -91 47.8 -91.7L62.6 -119Q63.3 -120.4 65.2 -120.4Z M140.4 -88.4H160.5Q161.4 -88.4 162 -87.8Q162.6 -87.2 162.6 -86.3V-2.1Q162.6 -1.2 162 -0.6Q161.4 0 160.5 0H140.4Q139.6 0 139 -0.6Q138.4 -1.2 138.4 -2.1V-5Q138.4 -5.5 138 -5.7Q137.7 -5.8 137.3 -5.3Q134.7 -1.7 130.9 -0.3Q127 1.2 121.8 1.2Q111.5 1.2 104.8 -5.1Q98.1 -11.4 98.1 -24.4V-86.3Q98.1 -87.2 98.7 -87.8Q99.3 -88.4 100.2 -88.4H120.3Q121.2 -88.4 121.8 -87.8Q122.4 -87.2 122.4 -86.3V-29.8Q122.4 -24.8 124.3 -22.1Q126.3 -19.4 130.1 -19.4Q133.9 -19.4 136.1 -22.4Q138.4 -25.3 138.4 -30.3V-86.3Q138.4 -87.2 139 -87.8Q139.6 -88.4 140.4 -88.4Z M238.2 -60.4V-2.1Q238.2 -1.2 237.6 -0.6Q237 0 236.1 0H216Q215.1 0 214.5 -0.6Q213.9 -1.2 213.9 -2.1V-58.5Q213.9 -63.5 211.9 -66.2Q210 -69 206.2 -69Q202.2 -69 200.1 -66.1Q197.9 -63.3 197.9 -58.1V-2.1Q197.9 -1.2 197.3 -0.6Q196.7 0 195.9 0H175.7Q174.9 0 174.3 -0.6Q173.7 -1.2 173.7 -2.1V-86.3Q173.7 -87.2 174.3 -87.8Q174.9 -88.4 175.7 -88.4H195.9Q196.7 -88.4 197.3 -87.8Q197.9 -87.2 197.9 -86.3V-83.1Q197.9 -82.6 198.4 -82.6Q198.8 -82.6 199.5 -83.2Q205 -89.8 214.8 -89.8Q226.5 -89.8 232.3 -82Q238.2 -74.3 238.2 -60.4Z M247.2 -112Q247.2 -118 251 -121.8Q254.8 -125.6 260.8 -125.6Q266.8 -125.6 270.5 -121.8Q274.2 -118 274.2 -112Q274.2 -106.1 270.4 -102.3Q266.6 -98.4 260.8 -98.4Q254.9 -98.4 251.1 -102.3Q247.2 -106.1 247.2 -112Z M248.9 -2.1V-86.3Q248.9 -87.2 249.5 -87.8Q250.1 -88.4 251 -88.4H271.1Q272 -88.4 272.6 -87.8Q273.2 -87.2 273.2 -86.3V-2.1Q273.2 -1.2 272.6 -0.6Q272 0 271.1 0H251Q250.1 0 249.5 -0.6Q248.9 -1.2 248.9 -2.1Z M348.7 -60.4V-2.1Q348.7 -1.2 348.1 -0.6Q347.5 0 346.7 0H326.5Q325.7 0 325.1 -0.6Q324.5 -1.2 324.5 -2.1V-58.5Q324.5 -63.5 322.5 -66.2Q320.5 -69 316.7 -69Q312.8 -69 310.6 -66.1Q308.5 -63.3 308.5 -58.1V-2.1Q308.5 -1.2 307.9 -0.6Q307.3 0 306.4 0H286.3Q285.4 0 284.8 -0.6Q284.2 -1.2 284.2 -2.1V-86.3Q284.2 -87.2 284.8 -87.8Q285.4 -88.4 286.3 -88.4H306.4Q307.3 -88.4 307.9 -87.8Q308.5 -87.2 308.5 -86.3V-83.1Q308.5 -82.6 308.9 -82.6Q309.3 -82.6 310 -83.2Q315.5 -89.8 325.3 -89.8Q337 -89.8 342.9 -82Q348.7 -74.3 348.7 -60.4Z M423.6 -60.4V-2.1Q423.6 -1.2 423 -0.6Q422.4 0 421.5 0H401.4Q400.6 0 400 -0.6Q399.4 -1.2 399.4 -2.1V-58.5Q399.4 -63.5 397.4 -66.2Q395.4 -69 391.6 -69Q387.7 -69 385.5 -66.1Q383.4 -63.3 383.4 -58.1V-2.1Q383.4 -1.2 382.8 -0.6Q382.2 0 381.3 0H361.2Q360.3 0 359.7 -0.6Q359.1 -1.2 359.1 -2.1V-86.3Q359.1 -87.2 359.7 -87.8Q360.3 -88.4 361.2 -88.4H381.3Q382.2 -88.4 382.8 -87.8Q383.4 -87.2 383.4 -86.3V-83.1Q383.4 -82.6 383.8 -82.6Q384.2 -82.6 384.9 -83.2Q390.4 -89.8 400.2 -89.8Q411.9 -89.8 417.8 -82Q423.6 -74.3 423.6 -60.4Z';

// `a` links home, for the owner's pages; `h1` heads the login form; `p` is
// for pages whose reader may have no session. Only the home link can drop the
// name: `iconOnly` shows the app icon alone, at 24px, as the viewer's
// first breadcrumb, and the caller sizes its hit target.
type BrandProps =
  | { class?: string; element: 'a'; iconOnly?: boolean }
  | { class?: string; element: 'h1' | 'p'; iconOnly?: never };

const brand = 'flex w-fit items-center gap-2.5 text-raven-ink dark:text-raven-title';

// The app icon. On paper, a 1px edge keeps the icon's cream tile from melting
// into the page; after dark it needs none.
const AppIcon: FC<{ size: 'compact' | 'regular' }> = ({ size }) => (
  <img
    src="/assets/app-icon.svg"
    alt=""
    width={size === 'compact' ? 24 : 34}
    height={size === 'compact' ? 24 : 34}
    class={`block shrink-0 rounded-[22.5%] ring-1 ring-raven-rule dark:ring-0 ${
      size === 'compact' ? 'size-6' : 'size-[30px] sm:size-[34px]'
    }`}
  />
);

// The full mark pairs the icon and wordmark. The viewer uses the icon alone.
// Login places the larger wordmark under its own illustration. The visually
// hidden text gives all three variants their accessible name.
const BrandContent: FC<{ variant: 'full' | 'icon' | 'wordmark' }> = ({ variant }) => (
  <>
    {variant === 'wordmark' ? null : <AppIcon size={variant === 'icon' ? 'compact' : 'regular'} />}
    {variant === 'icon' ? null : (
      <svg
        aria-hidden="true"
        viewBox="7 -126 417 126"
        class={`block w-auto fill-current ${variant === 'wordmark' ? 'h-[30px]' : 'h-[18px] sm:h-[20.5px]'}`}
      >
        <path d={WORDMARK_PATH} />
      </svg>
    )}
    <span class="sr-only">Muninn</span>
  </>
);

export const Brand: FC<BrandProps> = ({ class: extra = '', element, iconOnly = false }) => {
  if (element === 'a') {
    const layout = iconOnly ? 'grid shrink-0 place-items-center' : brand;
    return (
      <a href="/" class={`${layout} ${extra}`}>
        <BrandContent variant={iconOnly ? 'icon' : 'full'} />
      </a>
    );
  }
  const classes = `${brand} ${extra}`;
  return element === 'h1' ? (
    <h1 class={classes}>
      <BrandContent variant="wordmark" />
    </h1>
  ) : (
    <p class={classes}>
      <BrandContent variant="full" />
    </p>
  );
};
