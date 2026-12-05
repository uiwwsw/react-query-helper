# React Query Helper web deployment and SEO

Public origin: https://react-query-helper.vercel.app/. Korean `/`, English `/en/`. The library repository remains https://github.com/uiwwsw/react-query-helper and the npm package is @uiwwsw/react-query-helper.

`npm run build:site` builds the actual library, then generates static translated HTML. The first example from site/presets.mjs is rendered into the page at build time with analyzeSource, generateOptionsCode and Prettier, so the output is visible before any script runs. site/playground.ts bundles the same analyzer, generator and Prettier for the browser and regenerates the output as the reader edits the source; it is loaded when the reader reaches the playground or the page is idle. No code is sent to a server. Package tests remain independent of the demo.

Both pages provide descriptive titles, content, canonical URLs, reciprocal ko/en/x-default links, SoftwareApplication structured data, robots.txt and sitemap.xml. Keyword themes match TanStack Query v5 code generation, typed query keys, TypeScript APIs, query/mutation/infinite-query factories, watch and CI checks. API clients, caching and retries remain the application’s responsibility.

## CI/CD

GitHub CI tests the supported Node/React matrix and validates the bilingual site. Vercel Git integration builds production from main and previews for other branches/PRs. The Vercel build runs npm test before npm run build:site, so failing package tests prevent publishing that build. A failed deployment keeps the preceding production deployment. No repository-stored bearer token is necessary for native Git integration. npm publishing is a separate release process.

Local checks: npm test, npm run build:site, node scripts/check-site.mjs. Check public health and both languages after deployment. Site ownership and sitemap submission do not guarantee search indexing/ranking.

The demo serves the SUITE font from its own `/fonts/` directory (license included) with a render-blocking stylesheet and an early preload. `demo.js` only attaches interaction handlers; the first example is already in the HTML. GitHub integration deploys main to production and pull requests to previews.
