import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import './index.css'
import './styles/theme.css'
import './styles/home-tailwind.css'
import { matchRoutes } from 'react-router-dom'
import App, { ROUTES } from './App.jsx'
import { initCtaTracking } from './lib/track.js'
import { stripLocaleFromPathname } from './lib/locale.js'
import { loadPostBody } from './lib/posts.js'

initCtaTracking()

// A post's body is its own chunk. Fetch it first so the article renders in the
// first pass, as the prerendered page it replaces did, rather than after a gap.
const post = stripLocaleFromPathname(window.location.pathname).match(
  /^\/(?:blog|resources\/insights)\/([^/]+)\/?$/,
)
const bodyReady = post ? loadPostBody(post[1]).catch(() => {}) : Promise.resolve()

// Same reason for the page itself: each page is a lazy chunk, so fetch the one
// this URL needs before rendering. createRoot replaces the prerendered markup,
// and without this the page would flash empty while its chunk downloads.
const matches = matchRoutes(
  ROUTES.map(([path]) => ({ path })),
  stripLocaleFromPathname(window.location.pathname),
)
const component = matches && ROUTES.find(([path]) => path === matches[0].route.path)?.[1]
const pageReady = component?.preload ? component.preload().catch(() => {}) : Promise.resolve()

const ready = Promise.all([bodyReady, pageReady])

// English pages are prerendered from the same React tree, so React can adopt
// that markup (hydrate) instead of throwing it away and painting the page a
// second time, which delayed the largest paint on slow phones. Locale pages
// are translated on the server, so their markup no longer matches what React
// renders; those keep the full client render.
const isLocale = stripLocaleFromPathname(window.location.pathname) !== window.location.pathname
const rootEl = document.getElementById('root')
const app = (
  <StrictMode>
    <App />
  </StrictMode>
)

ready.then(() => {
  if (!isLocale && rootEl.hasChildNodes()) {
    hydrateRoot(rootEl, app, {
      // A mismatch makes React re-render that part on the client, so the page
      // still works; keep a count so a check can spot pages that need fixing.
      onRecoverableError: (err) => {
        ;(window.__hydrationErrors ||= []).push(String(err?.message || err).slice(0, 300))
        if (import.meta.env.DEV) console.warn('hydration fell back to a client render:', err)
      },
    })
  } else {
    createRoot(rootEl).render(app)
  }
})
