// Writes a real HTML file per route into dist/, so the JSON-LD, head tags,
// headings and body copy are in the served document instead of appearing only
// after the client bundle runs. Vercel's SPA rewrite in vercel.json only fires
// when no file matches, so dist/pricing/index.html wins for /pricing while
// anything unlisted (the 404) still falls through to the shell.
//
// Runs after both `vite build` and the SSR build — see the build script.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')

const template = readFileSync(join(dist, 'index.html'), 'utf8')
const MOUNT = '<div id="root"></div>'
if (!template.includes(MOUNT)) {
  throw new Error(`prerender: "${MOUNT}" not found in dist/index.html — the mount point changed`)
}

const { render } = await import(new URL('../dist-ssr/entry-server.js', import.meta.url))

// Seo/Canonical render their tags inside the tree, and renderToString of a
// partial tree emits them where they sit rather than in <head>. React hoists
// them once the client takes over; for the static file they have to be moved.
// rel="alternate" is in here for the same reason canonical is, and it matters
// more: Google only reads hreflang annotations from <head>. Left in the body
// (where renderToString puts them) all 21 alternates per page were ignored
// outright, so the 19 translated copies of every page were never linked to
// their English original. Matched on rel=, not on the attribute name — React
// emits it as hrefLang.
const HEAD_TAGS =
  /<title>[\s\S]*?<\/title>|<meta\s+(?:name|property)="[^"]*"[^>]*>|<link\s+rel="(?:canonical|alternate)"[^>]*>/g

// Each page is its own chunk, with its own stylesheets. The client build only
// links the shared stylesheet in the template, so without the lines below a
// static page first painted without its page styles and then jumped as they
// arrived (poor Cumulative Layout Shift on every page). The route -> component
// mapping is read from App.jsx so there is no second list to maintain.
const manifest = JSON.parse(readFileSync(join(dist, '.vite/manifest.json'), 'utf8'))
const appSource = readFileSync(join(root, 'src/App.jsx'), 'utf8')
const componentFiles = Object.fromEntries(
  [...appSource.matchAll(/const (\w+) = page\(\(\) => import\('\.\/([^']+)'\)\)/g)].map((m) => [m[1], `src/${m[2]}`]),
)
const routeTable = [...appSource.matchAll(/^\s*\['([^']+)', (\w+)\],/gm)].map(([, path, name]) => ({
  pattern: path === '*' ? /.*/ : new RegExp(`^${path.replace(/:\w+/g, '[^/]+')}$`),
  file: componentFiles[name],
}))
if (!routeTable.length || routeTable.some((r) => !manifest[r.file])) {
  throw new Error('prerender: could not map the routes in App.jsx to the build manifest')
}

function pageStyles(route) {
  const file = routeTable.find((r) => r.pattern.test(route.replace(/(.)\/$/, '$1')))?.file
  const css = new Set()
  const seen = new Set()
  const visit = (key) => {
    if (seen.has(key) || !manifest[key]) return
    seen.add(key)
    for (const imported of manifest[key].imports ?? []) visit(imported)
    for (const href of manifest[key].css ?? []) css.add(href)
  }
  visit(file)
  // Vite's runtime skips a stylesheet that is already linked, so none loads twice.
  return [...css]
    .filter((href) => !template.includes(href))
    .map((href) => `<link rel="stylesheet" crossorigin href="/${href}">`)
    .join('')
}

// Lets api/i18n-ssr.js tell a page from this deployment apart from one still
// served by the previous deployment, so it never caches a translation of an
// old page. Vercel sets the commit SHA at build time and at run time.
const BUILD_META = process.env.VERCEL_GIT_COMMIT_SHA
  ? `<meta name="smslocal-build" content="${process.env.VERCEL_GIT_COMMIT_SHA}">`
  : ''

function buildPage(body, route, htmlAttrs = 'lang="en"') {
  // Marked so the client can drop them once React has rendered its own copies —
  // React hoists its tags into <head> without noticing these, and two <title>
  // elements is invalid HTML with no defined winner. See Canonical.jsx.
  const lifted = (body.match(HEAD_TAGS) ?? []).map((tag) =>
    tag.replace(/^<(\w+)/, '<$1 data-prerendered'),
  )
  const rest = body.replace(HEAD_TAGS, '')
  // The template ships a placeholder <title>; drop it when the page rendered
  // its own, or the document ends up with two and the browser keeps the stub.
  const base = lifted.some((tag) => tag.startsWith('<title'))
    ? template.replace(/<title>[\s\S]*?<\/title>/, '')
    : template
  return base
    .replace(/<html[^>]*>/, `<html ${htmlAttrs}>`)
    .replace('</head>', () => `${pageStyles(route)}${lifted.join('')}${BUILD_META}</head>`)
    .replace(MOUNT, () => `<div id="root">${rest}</div>`)
}

// Both lists derive from generated data, so a route added in App.jsx or a post
// added to the archive flows in without a second list to keep in sync.
const pageDates = JSON.parse(readFileSync(join(root, 'src/data/pageDates.generated.json'), 'utf8'))
const posts = JSON.parse(readFileSync(join(root, 'src/data/importedPosts.generated.json'), 'utf8'))
const staticRoutes = Object.keys(pageDates)
// Signup steps 2 and 3 are built so a refresh works, but they only make sense
// mid-signup, so they are left out of the sitemaps and llms.txt.
const UNLISTED = new Set(['/verify', '/register'])
const listedRoutes = staticRoutes.filter((r) => !UNLISTED.has(r))
const postRoutes = posts.map((post) => post.routePath ?? `/blog/${post.slug}`)

// Country pages are a dynamic route, so they aren't in pageDates. Every country
// in the generated data gets one; the ones without authored content render
// verified facts only and say so.
const countryRoutes = JSON.parse(
  readFileSync(join(root, 'src/data/countryPages.generated.json'), 'utf8'),
).map((c) => `/country-code/${c.slug}`)

const routes = [...staticRoutes, ...postRoutes, ...countryRoutes]

// Translated pages get one sitemap per language (sitemap-<code>.xml), each URL
// as its own <url> entry carrying the full set of alternates. That is the
// format Google documents for hreflang in sitemaps: "create a separate <url>
// element for each URL", each listing every language version including
// itself. Until now only the English URLs were entries and the translations
// appeared solely as alternates under them, so the locale URLs were never
// submitted for crawling in their own right. They stay out of the English
// sub-sitemaps so those keep describing English pages only.
//
// SITEMAP_LOCALES decides which languages are submitted. All 19 by default;
// trim it (e.g. to the languages that have had a human review) without
// touching anything else — hreflang in <head> is unaffected either way.
const { LANGUAGES } = await import(new URL('../src/data/languages.js', import.meta.url))
const { isTranslatedRoute } = await import(new URL('../src/data/i18nScope.js', import.meta.url))
// Every route the site has, minus the handful that opt out — the same
// predicate the client uses, so the pages the switcher and hreflang advertise
// can't drift from the ones api/i18n-ssr will actually serve.
const TRANSLATED_ROUTES = routes.filter(isTranslatedRoute)

// Sitemaps: an index at /sitemap.xml pointing at one sub-sitemap per content
// type, matching how the pages are actually grouped. Only canonical URLs go in
// — posts are listed at the one routePath they were imported under, never at
// their second reachable path — and lastmod reuses the dates each page already
// declares in its own schema. No priority/changefreq: Google ignores both, so
// inventing values would only add noise.
//
// Each file carries an <?xml-stylesheet?> pointing at /sitemap.css, which makes
// browsers render a readable list. Crawlers ignore it and read the raw XML.
// It was an XSLT stylesheet until Chrome removed XSLT support.
const SITE = 'https://www.smslocal.com'
const STYLE = '<?xml-stylesheet type="text/css" href="/sitemap.css"?>'
// Country pages have no per-page date of their own; they change when the
// authored content does, so they inherit the date of that file's last commit.
// gen-page-dates.mjs records it (a checkout mtime would be the deploy date, which
// made all 195 country pages look modified on every deploy).
const countryContentDate = JSON.parse(
  readFileSync(join(root, 'src/data/countryContentDate.generated.json'), 'utf8'),
).date

function lastmodFor(route) {
  if (pageDates[route]) return pageDates[route]
  const post = posts.find((p) => (p.routePath ?? `/blog/${p.slug}`) === route)
  if (post?.modifiedISO) return post.modifiedISO.slice(0, 10)
  if (route.startsWith('/country-code/')) return countryContentDate
  return ''
}

const routeOf = (p) => p.routePath ?? `/blog/${p.slug}`

// Split by page type, not by blog category: area-code posts are blog posts like
// any other, so two sub-sitemaps for them was a division without a difference.
const englishGroups = [
  { file: 'page-sitemap.xml', routes: listedRoutes },
  { file: 'post-sitemap.xml', routes: posts.map(routeOf) },
  { file: 'country-code-sitemap.xml', routes: countryRoutes },
]

// See the note above TRANSLATED_ROUTES. Same listed routes as the English
// sitemaps (so no signup-step or opted-out page), filtered to the ones that
// actually exist in every language.
const SITEMAP_LOCALES = LANGUAGES.map((l) => l.code)
const localeRoutes = englishGroups.flatMap((g) => g.routes).filter(isTranslatedRoute)
const localeGroups = SITEMAP_LOCALES.map((code) => ({
  file: `sitemap-${code}.xml`,
  routes: localeRoutes,
  locale: code,
}))

const groups = [...englishGroups, ...localeGroups].filter((g) => g.routes.length)

// The same alternates every page already carries in its <head> (HreflangTags.jsx),
// repeated on every <url> entry, English and translated alike — the set is
// identical for each language version of a page, and includes the entry's own
// URL, as Google's sitemap hreflang format requires. Routes that opt out of
// translation get none, matching the head.
const TRANSLATED_SET = new Set(TRANSLATED_ROUTES)
const alternate = (hreflang, href) =>
  `\n    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${href}"/>`
function alternatesFor(route, loc) {
  if (!TRANSLATED_SET.has(route)) return ''
  const english = `${SITE}${loc}`
  return (
    alternate('x-default', english) +
    alternate('en', english) +
    LANGUAGES.map(({ code, hreflang }) => alternate(hreflang ?? code, `${SITE}/${code}${loc}`)).join('')
  )
}

const urlsetFor = (list, locale = null, dateFor = lastmodFor) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n${STYLE}\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n` +
  list
    .map((route) => {
      // A translation is rendered from the English file at request time, so it
      // changes exactly when the English page does and shares its lastmod.
      const lastmod = dateFor(route)
      // Trailing slash: the served form (vercel.json trailingSlash: true). A
      // sitemap listing the slash-less URL would list a redirect.
      const loc = route.endsWith('/') ? route : `${route}/`
      const own = locale ? `/${locale}${loc}` : loc
      return `  <url>\n    <loc>${SITE}${own}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ''}${alternatesFor(route, loc)}\n  </url>`
    })
    .join('\n') +
  `\n</urlset>\n`

for (const g of groups) writeFileSync(join(dist, g.file), urlsetFor(g.routes, g.locale ?? null))

// The index's lastmod per sub-sitemap is the newest page inside it, so it moves
// only when something in that group actually changed.
const indexEntries = groups
  .map((g) => {
    const newest = g.routes.map(lastmodFor).filter(Boolean).sort().pop()
    return `  <sitemap>\n    <loc>${SITE}/${g.file}</loc>${newest ? `\n    <lastmod>${newest}</lastmod>` : ''}\n  </sitemap>`
  })
  .join('\n')

writeFileSync(
  join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n${STYLE}\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${indexEntries}\n</sitemapindex>\n`,
)
console.log(`sitemaps — index + ${groups.length} groups: ${groups.map((g) => `${g.file} (${g.routes.length})`).join(', ')}`)

// Every real route is a file on disk, so vercel.json no longer rewrites unknown
// paths to a shell — they fall through to this, which Vercel serves with a real
// 404 status instead of the 200 a rewrite would have given. Rendering the app's
// own catch-all keeps the nav, footer and styling; a path that matches no route
// is exactly what a visitor hitting a dead URL sees.
try {
  writeFileSync(join(dist, '404.html'), buildPage(render('/404'), '/404'))
} catch (error) {
  // A plain shell still beats Vercel's default page if the app can't render.
  console.warn(`prerender — 404 page fell back to the bare shell: ${error.message.split('\n')[0]}`)
  writeFileSync(join(dist, '404.html'), template)
}

let written = 0
const failed = []
const meta = {}
for (const route of routes) {
  let body
  try {
    body = render(route)
  } catch (error) {
    // One bad page shouldn't cost every other page its prerender — it just
    // falls back to the SPA shell, which is the old behaviour.
    failed.push(`${route}: ${error.message.split('\n')[0]}`)
    continue
  }
  // Each page's own title/description, straight off what it just rendered —
  // llms.txt below is built from these rather than a second hand-kept list.
  meta[route] = {
    title: (body.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1] ?? '',
    description: (body.match(/<meta\s+name="description"\s+content="([^"]*)"/) || [])[1] ?? '',
  }
  const file = route === '/' ? join(dist, 'index.html') : join(dist, route, 'index.html')
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, buildPage(body, route))
  written += 1
}

console.log(
  `prerender — ${written}/${routes.length} routes (${staticRoutes.length} static, ${postRoutes.length} posts)`,
)
if (failed.length) {
  console.warn(`prerender — ${failed.length} route(s) fell back to the SPA shell:`)
  for (const f of failed) console.warn(`  ${f}`)
}

// Translated pages are NOT written here. Every /<locale>/... URL is rendered
// at request time by api/i18n-ssr and cached at the edge for 7 days, which is
// how the reference implementation this was adapted from does it. Writing them
// at build time meant 5,491 routes × 19 languages = 104,329 files per build,
// almost all of which are never requested; a crawler receives the same HTML
// either way. The English pages written above are the origin that function
// fetches and translates, so they stay.
console.log(
  `prerender i18n — ${TRANSLATED_ROUTES.length} routes × ${LANGUAGES.length} languages served at request time by api/i18n-ssr (none prerendered)`,
)

// llms.txt — the AI-crawler counterpart to robots.txt/sitemap.xml. Crawlers that
// don't execute JavaScript get the same curated map a person would, in markdown
// rather than XML. Titles and descriptions come from `meta` above, i.e. from the
// pages themselves, so this cannot describe the site as something it isn't.
const decode = (s) =>
  s
    // Numeric entities in both forms — React escapes apostrophes as &#x27;.
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    // Ampersand last, so "&amp;lt;" cannot decode twice into a tag.
    .replace(/&amp;/g, '&')

// Titles carry the " | SMSLocal" suffix for search results; it is redundant when
// every line already sits under an SMSLocal heading.
const label = (route) => decode(meta[route]?.title ?? route).replace(/\s*\|\s*SMSLocal\s*$/, '')
const blurb = (route) => decode(meta[route]?.description ?? '')

const link = (route) => {
  const d = blurb(route)
  return `- [${label(route)}](${SITE}${route.endsWith('/') ? route : `${route}/`})${d ? `: ${d}` : ''}`
}

// Grouped by the route prefixes the site is already organised around, so the
// sections stay right as pages are added.
const startsWith = (...prefixes) => (r) =>
  prefixes.some((p) => r === p || r.startsWith(`${p}/`))
const used = new Set()
const take = (pred) => {
  const hit = listedRoutes.filter((r) => !used.has(r) && pred(r))
  for (const r of hit) used.add(r)
  return hit
}

// Hubs first (exact match), then each division. `take` removes what it claims,
// so /products is claimed by Core before /products/ai-agents is scanned.
const sections = [
  ['Core', take((r) => ['/', '/pricing', '/products', '/platform', '/solutions'].includes(r))],
  ['AI agents', take(startsWith('/products/ai-agents'))],
  ['Channels', take(startsWith('/products/channels'))],
  ['Social & apps', take(startsWith('/products/social-and-apps'))],
  ['Inbox & analytics', take(startsWith('/products/inbox-and-analytics'))],
  ['Platform', take(startsWith('/platform'))],
  ['By industry', take(startsWith('/solutions/industry'))],
  ['Services', take(startsWith('/solutions/services'))],
  ['Comparisons', take(startsWith('/compare'))],
  ['Country codes', countryRoutes],
  ['Resources', take(startsWith('/resources', '/blog'))],
  ['Company', take(() => true)],
]

const postsByCategory = new Map()
for (const p of posts) {
  const key = p.category ?? 'Articles'
  if (!postsByCategory.has(key)) postsByCategory.set(key, [])
  postsByCategory.get(key).push(p)
}

const llms = [
  '# SMSLocal',
  '',
  '> Business messaging platform for bulk SMS, WhatsApp Business API, RCS, voice and web chat, with AI agents for support, sales and booking. Send campaigns, alerts and two-way conversations from one dashboard or API.',
  '',
  'This file is a map of the site for AI crawlers and assistants. Every link below is a canonical URL; the same pages are listed machine-readably in [the sitemap index](' + SITE + '/sitemap.xml).',
  '',
  ...sections.flatMap(([name, list]) => (list.length ? [`## ${name}`, '', ...list.map(link), ''] : [])),
  ...[...postsByCategory.entries()].flatMap(([category, list]) => [
    `## ${category}`,
    '',
    ...list.map((p) => link(routeOf(p))),
    '',
  ]),
].join('\n')

writeFileSync(join(dist, 'llms.txt'), `${llms.trimEnd()}\n`)
console.log(
  `llms.txt — ${routes.length} links across ${sections.filter(([, l]) => l.length).length + postsByCategory.size} sections`,
)
