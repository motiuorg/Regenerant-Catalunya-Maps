import { defineConfig } from "astro/config";

const SITE_URL = 'https://motiuorg.github.io';

// `astro dev` only: let Vite process @fontsource CSS imports during SSR. Without
// this the dev server 500s on every page ("Unknown file extension .css").
// Builds are unaffected (the array is unchanged for `astro build`).
const IS_DEV_SERVER = process.argv.includes('dev');

// Territorial-pressures PROTOTYPE route (/territory/). Injected only for the dev
// server or an explicit RC2_TERRITORY_LAYER=1 build; otherwise the page module
// is not part of the build at all. Case data is gated separately (see
// src/lib/territory/adapter.ts) — this flag never admits unapproved cases.
const TERRITORY_LAYER = IS_DEV_SERVER || process.env.RC2_TERRITORY_LAYER === '1';
const territoryRoute = {
  name: 'rc2-territory-prototype',
  hooks: {
    'astro:config:setup': ({ injectRoute }) => {
      if (TERRITORY_LAYER) {
        injectRoute({ pattern: '/territory', entrypoint: './src/territory/TerritoryPage.astro' });
      }
    },
  },
};

export default defineConfig({
  integrations: [territoryRoute],
  site: SITE_URL,
  base: '/Regenerant-Catalunya-Maps',
  output: "static",
  outDir: "./dist",
  build: { format: "directory" },
  // The design system ships Astro components + CSS as source; make sure Vite
  // processes it from node_modules during SSR as well as in the client build.
  vite: {
    ssr: { noExternal: ["@motiu/design", ...(IS_DEV_SERVER ? [/^@fontsource/] : [])] },
  },
});
