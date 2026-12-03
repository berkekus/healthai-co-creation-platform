# Meeting Feedback — Group 1 (Visible Fixes) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close every visible issue the professor raised on 10 November: one stable navbar on every page, a lighter and truthful landing page, consistent naming, a dashboard that fits one screen, and a post list where "my posts" is a filter and all statuses show by default.

**Architecture:** Frontend only (plus one backend regression test in Task 8). The landing page's private `TopNav` is deleted and the app `Navbar` gains a `variant="landing"` mode, so one component renders the header everywhere. Landing sections that are hidden stay in code behind a `LANDING_SECTIONS` flag object. "My posts" becomes the `Myself` option of the existing Posted-by filter, mapped to the existing `mine=true` server query.

**Tech Stack:** React 18 + TypeScript, react-router-dom v6, react-i18next (5 locales: en, tr, es, nl, pt), Tailwind, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-03-meeting-feedback-design.md` — Grup 1 (sections 1.1–1.5). Read it before starting.

## Global Constraints

- Every user-visible string goes through i18n and exists in all 5 locale files (`frontend/src/i18n/locales/{en,tr,es,nl,pt}.json`); `src/tests/i18nParity.test.ts` and `src/tests/I18nLiterals.test.tsx` must stay green. When a key is removed, remove it from all 5 files.
- Visual language is kept: pill (`rounded-full`) hovers and active states, `hai-plum` for the active link, existing button styles, fonts and `LanguageToggle` unchanged.
- Hidden landing sections are **not deleted**: their JSX and i18n keys stay, gated by `LANDING_SECTIONS`.
- The registration role page is not touched (out of scope for this group anyway).
- Copy rules: "Browse posts" (and its translations) → **Find projects**; "Post an opportunity" (and translations) → **Create a project post**.
- Run frontend tests from `frontend/`: `npx vitest run <file>`; full suite `npm test`; type check + build `npm run build`.
- Work on a branch off `frontend-fix` (e.g. `meeting-feedback-ui`); one commit per task; commit messages are plain sentences like the repo's history, ending with the attribution line the session requires.

## Review Focus

1. **Old links keep working:** `/posts?mine=true`, `/posts?mine=true&status=draft` and `/posts?status=all` (bookmarks, notification links) must show the same posts as before → tests in Task 6.
2. **Signed-in user on the landing page on a phone** must reach Sign out (the original complaint) → test in Task 2 (drawer/account menu present in `variant="landing"`).
3. **`/#trust` or `/#how` clicked from another page** must land on that section, not at the top and not hidden under the fixed header → tests in Task 1, `scroll-mt-*` in Task 3.
4. **Myself + "Save search"** would save a search that silently means "anyone" → the save-search action is hidden while `Myself` is selected; test in Task 6.
5. **Long Turkish labels at 1280px** ("Nasıl çalışır · Güven · Hakkında | Kontrol Paneli · Proje Bul · Toplantılar") must not push the avatar or language menu off screen → manual check in Task 9.

---

### Task 1: Hash-aware scrolling

**Files:**
- Modify: `frontend/src/router/ScrollToTop.tsx`
- Test: `frontend/src/tests/ScrollToTop.test.tsx`

**Interfaces:**
- Produces: navigating to `/#how` or `/#trust` (from another path or on the landing page itself) scrolls the element with that id into view. Tasks 2–3 rely on this for the How it works / Trust links.

- [ ] **Step 1: Write the failing tests** (add to the existing `describe('ScrollToTop')`, reusing its render helper style)

```tsx
it('scrolls to the section named in the hash when arriving from another page', async () => {
  // render routes "/dashboard" and "/" where "/" contains <section id="how" />
  // stub Element.prototype.scrollIntoView = vi.fn()
  // navigate (PUSH) from /dashboard to /#how
  await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled())
  expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts[0]).toHaveProperty('id', 'how')
  expect(window.scrollTo).not.toHaveBeenCalledWith(0, 0)
})

it('scrolls to a section when only the hash changes on the same page', async () => {
  // start at "/", navigate to "/#trust"
  await waitFor(() => expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts.at(-1)).toHaveProperty('id', 'trust'))
})
```

- [ ] **Step 2: Run to verify they fail**
Run: `npx vitest run src/tests/ScrollToTop.test.tsx` — Expected: the two new tests FAIL, the three existing ones PASS.

- [ ] **Step 3: Implement** — read `hash` from `useLocation()`. When `hash` is non-empty (and navigation is not POP), skip `scrollTo(0,0)` and call `document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' })` inside `requestAnimationFrame` (the target page may render after the effect). Run the effect on `[pathname, hash, navigationType]`; keep the existing "query-only change keeps position" behaviour.

- [ ] **Step 4: Run to verify all five pass** — same command, Expected: PASS.

- [ ] **Step 5: Commit** — "Scroll to the linked section when a URL carries a hash"

---

### Task 2: One navbar for every page

**Files:**
- Modify: `frontend/src/components/layout/Navbar.tsx`
- Test: `frontend/src/tests/Navbar.test.tsx`

**Interfaces:**
- Consumes: Task 1 (hash links scroll).
- Produces: `export default function Navbar({ variant = 'app' }: { variant?: 'app' | 'landing' })`. Task 3 renders `<Navbar variant="landing" />`.

Decisions this task implements (spec 1.1):
- Info links, shown to **everyone**, in this order, left of the app links: How it works → `"/#how"` (`t('landing.nav.how')`), Trust → `"/#trust"` (`t('landing.nav.trust')`), About → `ROUTES.ABOUT` (`t('nav.about')`). The guest-only "Home" link is removed (the logo goes home).
- Signed in: a thin divider, then Dashboard · Find projects (`t('nav.browse')`, renamed in Task 5) · Meetings (· Admin for admins), then the existing right cluster (messages, notifications, avatar menu, language).
- Signed out: info links, then Sign in / Sign up (existing styles) and language.
- Desktop link row breakpoints: signed in `xl:flex` (≥1280px), signed out `md:flex`. Below that, a hamburger for **both** guests and members; the drawer lists info links, then (members) app links + Messages, or (guests) Sign in / Sign up.
- `variant="landing"`: header is `fixed inset-x-0 top-0` instead of `sticky`; while `window.scrollY < 8` it is translucent (`bg-white/25 backdrop-blur-md border-transparent`), after that the normal `bg-white/90 border-line`. Expose the state as `data-scrolled="true|false"` on `<header>` for tests. `variant="app"` stays as today (sticky, white).
- Active state for info links: About uses the existing `isActive`; hash links are never "active".

- [ ] **Step 1: Write the failing tests** (keep the three existing tests)

```tsx
it('shows How it works, Trust and About before Dashboard for a signed-in user', () => {
  renderNavbar()   // existing helper, signed in as ana, Turkish
  const links = within(screen.getByRole('navigation')).getAllByRole('link').map(a => a.getAttribute('href'))
  expect(links.slice(0, 4)).toEqual(['/#how', '/#trust', ROUTES.ABOUT, ROUTES.DASHBOARD])
})

it('shows the same info links to guests, with sign in and sign up', () => {
  useAuthStore.setState({ user: null, isAuthenticated: false })
  renderNavbar()
  const nav = within(screen.getByRole('navigation'))
  expect(nav.getAllByRole('link').map(a => a.getAttribute('href'))).toEqual(['/#how', '/#trust', ROUTES.ABOUT])
  expect(screen.getByRole('link', { name: i18n.t('nav.signUp') })).toHaveAttribute('href', ROUTES.REGISTER)
})

it('gives guests a menu button on small screens too', () => {
  useAuthStore.setState({ user: null, isAuthenticated: false })
  renderNavbar()
  fireEvent.click(screen.getByRole('button', { name: i18n.t('nav.toggleMenu') }))
  expect(screen.getAllByRole('link', { name: i18n.t('nav.about') })).toHaveLength(2)
})

it('keeps the account menu, and with it sign out, on the landing page', () => {
  render(<MemoryRouter initialEntries={['/']}><Navbar variant="landing" /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Hesap menüsü' }))
  expect(screen.getByRole('menuitem', { name: i18n.t('nav.signOut') })).toBeInTheDocument()
})

it('is see-through over the landing hero and turns solid once the page scrolls', () => {
  render(<MemoryRouter initialEntries={['/']}><Navbar variant="landing" /></MemoryRouter>)
  const header = screen.getByRole('banner')
  expect(header).toHaveAttribute('data-scrolled', 'false')
  Object.defineProperty(window, 'scrollY', { value: 200, configurable: true })
  fireEvent.scroll(window)
  expect(header).toHaveAttribute('data-scrolled', 'true')
})
```

- [ ] **Step 2: Run to verify the new tests fail** — `npx vitest run src/tests/Navbar.test.tsx`.
- [ ] **Step 3: Implement** the decisions above in `Navbar.tsx`. Build the info-link list once and reuse it in the desktop row and the drawer.
- [ ] **Step 4: Run to verify all pass** — same command.
- [ ] **Step 5: Commit** — "One navbar with How it works, Trust and About for everyone"

---

### Task 3: Landing page uses the shared navbar; trimmed sections

**Files:**
- Modify: `frontend/src/pages/LandingPage.tsx`
- Modify: `frontend/src/i18n/locales/{en,tr,es,nl,pt}.json` (remove `landing.actions.requestAccess`, `landing.trust.gdprNative`, `landing.nav.myMeetingRequests`, `landing.nav.platform`, `landing.nav.directory` **only if** no longer referenced anywhere — check with grep first)
- Test: `frontend/src/tests/LandingAuth.test.tsx`

**Interfaces:**
- Consumes: `Navbar` with `variant="landing"` (Task 2).
- Produces: `export const LANDING_SECTIONS = { upcoming: false, stats: false } as const` in `LandingPage.tsx`; the Structured collaboration section now carries `id="trust"` (Task 4 edits its cards).

Decisions (spec 1.2):
- Delete `TopNav` and `NavDivider`; render `<Navbar variant="landing" />` in their place. Keep `Logo` only if still used.
- "Request Access" is gone everywhere: the bottom CTA row shows `t('landing.actions.signUp')` → `ROUTES.REGISTER` for guests and keeps Find projects → `ROUTES.POSTS` for members.
- Delete the stacked-headlines `#trust` section (GDPR Native / Built for European Institutions / body / audit trail / zero patient data). Move its look onto the Structured collaboration section: `bg-hai-mint` plus the same dot `backgroundImage`/`backgroundSize` style, and drop that section's `from-hai-mint` top gradient div. Give the Structured collaboration section `id="trust"` and `scroll-mt-24`; add `scroll-mt-24` to `#how` too.
- `LANDING_SECTIONS.stats` gates the whole 4-card stats grid (`landing-stats-grid`); `LANDING_SECTIONS.upcoming` gates the Upcoming features section. JSX and i18n keys stay.
- Keep the map (`#platform`) and the trust strip under the hero.

- [ ] **Step 1: Rewrite the failing tests** in `LandingAuth.test.tsx` (replace the two `landing authentication navigation` tests; keep the GuestRoute tests)

```tsx
it('gives members the app navbar on the landing page, with no registration offers', () => {
  signIn()
  render(<MemoryRouter><LandingPage /></MemoryRouter>)
  const nav = within(screen.getByRole('navigation'))
  expect(nav.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', ROUTES.DASHBOARD)
  expect(nav.getByRole('link', { name: 'Find Projects' })).toHaveAttribute('href', ROUTES.POSTS)
  expect(screen.getByRole('button', { name: 'Account menu' })).toBeInTheDocument()
  expect(document.querySelector(`a[href="${ROUTES.REGISTER}"]`)).toBeNull()
})

it('offers guests Sign up, never Request Access', () => {
  render(<MemoryRouter><LandingPage /></MemoryRouter>)
  expect(screen.queryByText('Request Access')).not.toBeInTheDocument()
  expect(screen.getAllByRole('link', { name: 'Sign up' })[0]).toHaveAttribute('href', ROUTES.REGISTER)
})

it('drops the repeated GDPR headline and hides unverified numbers and upcoming features', () => {
  render(<MemoryRouter><LandingPage /></MemoryRouter>)
  expect(screen.queryByText(i18n.t('landing.trust.gdprNative'))).not.toBeInTheDocument()
  expect(screen.queryByText('1000+')).not.toBeInTheDocument()
  expect(screen.queryByText('30+')).not.toBeInTheDocument()
  expect(screen.queryByText(i18n.t('landing.upcoming.subtitle'))).not.toBeInTheDocument()
  expect(document.getElementById('trust')).toHaveTextContent(i18n.t('landing.structured.titleLine1'))
  expect(document.getElementById('how')).not.toBeNull()
})
```

Adjust the exact accessible names to the English strings (`nav.accountMenu`, `nav.signUp` — "Find Projects" lands with Task 5's rename; until then assert `i18n.t('nav.browse')`).

- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/tests/LandingAuth.test.tsx`.
- [ ] **Step 3: Implement** the decisions above. Grep each removed i18n key across `frontend/src` before deleting it.
- [ ] **Step 4: Run** `npx vitest run src/tests/LandingAuth.test.tsx src/tests/SiteChrome.test.tsx src/tests/i18nParity.test.ts` — Expected: PASS.
- [ ] **Step 5: Commit** — "Landing page: shared navbar, no Request Access, GDPR headline removed, stats and upcoming hidden"

---

### Task 4: Structured collaboration cards open and explain the platform

**Files:**
- Modify: `frontend/src/pages/LandingPage.tsx` (Structured collaboration section)
- Modify: `frontend/src/i18n/locales/{en,tr,es,nl,pt}.json` (`landing.structured.*`)
- Test: `frontend/src/tests/LandingAuth.test.tsx` (or a new `LandingStructured.test.tsx`)

**Interfaces:**
- Consumes: Task 3's section (`id="trust"`).
- Produces: nothing used later.

Decisions (spec 1.2): each of the three "+" cards becomes a disclosure: a `<button aria-expanded aria-controls>` holding the title and a `+`/`−` icon; the panel below shows the description. Keep each card's current colours. The card title "Verified Accounts" stays as it is (Berke's decision). The fourth card (questions → privacy policy link) is unchanged. These texts are drafts for the professor's approval; ship them now.

New keys and exact English copy (translate faithfully into tr, es, nl, pt):

| Key | English |
|---|---|
| `landing.structured.directoryMatchingDesc` | Clinicians and engineers publish short, structured posts: the health domain, the expertise they need, the project stage and the commitment expected. The directory ranks posts by how well they fit your profile, so partners are found by design, not by coincidence or personal networks. |
| `landing.structured.institutionalVerificationDesc` | Every account starts with a confirmed email address and states its role and institution, so you know who you are talking to before the first meeting. |
| `landing.structured.ndaMeetingFlowDesc` | Interest starts with a short message. The post owner proposes times, the other side picks one, and you meet on your own Zoom or Teams. Ideas stay high-level until both sides choose to go further, and the post closes as "Partner found" once a collaboration forms. |

- [ ] **Step 1: Write the failing test**

```tsx
it('opens a Structured collaboration card to explain it', () => {
  render(<MemoryRouter><LandingPage /></MemoryRouter>)
  const card = screen.getByRole('button', { name: /Directory & Matching/ })
  expect(card).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByText(/found by design/)).not.toBeInTheDocument()
  fireEvent.click(card)
  expect(card).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByText(/found by design/)).toBeVisible()
})
```

- [ ] **Step 2: Run to verify it fails.**
- [ ] **Step 3: Implement** a small `StructuredCard({ title, body, tone }: { title: string; body: string; tone: 'white' | 'teal' })` inside `LandingPage.tsx` with its own `useState` and `useId`, and add the keys to all 5 locales.
- [ ] **Step 4: Run** the test file plus `src/tests/i18nParity.test.ts` — Expected: PASS.
- [ ] **Step 5: Commit** — "Structured collaboration cards open to explain how the platform works"

---

### Task 5: Find projects and Create a project post, everywhere

**Files:**
- Modify: `frontend/src/i18n/locales/{en,tr,es,nl,pt}.json`
- Create: `frontend/src/tests/copyNames.test.ts`

**Interfaces:**
- Produces: `nav.browse` = Find projects label; `dashboard.postOpportunity` = Create a project post label. Keys are **not** renamed, only values, so no component changes.

Exact values:

| Locale | `nav.browse` (and every other "browse posts" label) | `dashboard.postOpportunity` (and every other "post an opportunity" label) |
|---|---|---|
| en | Find Projects | Create a project post |
| tr | Proje Bul | Proje ilanı oluştur |
| es | Buscar proyectos | Crear una publicación de proyecto |
| nl | Projecten zoeken | Projectbericht maken |
| pt | Encontrar projetos | Criar uma publicação de projeto |

Also rewrite running text that names the old screens (e.g. en `posts.browse`, `dashboard.browsePosts`, `dashboard.quickActions.browseTitle/browseCta/postTitle`, the tour's `browse.desc/screen/routeLabel`, `post.screen`, `noticePublished`, `profile` hint "...on Browse Posts") to use the new names, in all 5 locales. Make `landing.nav.findProjects` equal to `nav.browse` in each locale.

- [ ] **Step 1: Write the failing test**

```ts
import en from '../i18n/locales/en.json'; import tr from '../i18n/locales/tr.json'
import es from '../i18n/locales/es.json'; import nl from '../i18n/locales/nl.json'; import pt from '../i18n/locales/pt.json'

const RETIRED: Record<string, RegExp> = {
  en: /browse posts|post (an )?opportunity/i,
  tr: /İlanları Keşfet|Fırsat paylaş/i,
  es: /Explorar publicaciones|Publicar una oportunidad/i,
  nl: /Berichten verkennen|Mogelijkheid plaatsen/i,
  pt: /Explorar publicações|Publicar uma oportunidade/i,
}
const strings = (o: unknown): string[] => typeof o === 'string' ? [o] : Object.values(o as object).flatMap(strings)

it.each(Object.entries({ en, tr, es, nl, pt }))('%s uses one name per screen', (lng, file) => {
  expect(strings(file).filter(s => RETIRED[lng].test(s))).toEqual([])
  expect((file as any).nav.browse).toBe((file as any).landing.nav.findProjects)
})
```

- [ ] **Step 2: Run to verify it fails** — `npx vitest run src/tests/copyNames.test.ts`.
- [ ] **Step 3: Implement** — edit the five locale files.
- [ ] **Step 4: Run** `npm test` — Expected: all PASS (fix any test asserting old labels, e.g. `LandingAuth`, `DashboardCounts`, `PostListPage`).
- [ ] **Step 5: Commit** — "Call the directory Find projects and the create button Create a project post"

---

### Task 6: Post list — Myself filter first, all statuses by default

**Files:**
- Modify: `frontend/src/pages/posts/PostListPage.tsx`
- Modify: `frontend/src/i18n/locales/{en,tr,es,nl,pt}.json` (add `posts.postedByOptions.myself`; remove `posts.viewFullDirectory`, `posts.heroBadgeMine`, `posts.heroTitleMine`, `posts.heroDescMine` once unused)
- Test: `frontend/src/tests/PostListPage.test.tsx`

**Interfaces:**
- Produces: URL contract — `by=me` means my posts; `mine=true` (legacy) is read as `by=me`; `status` empty means all statuses; `status=open` is an explicit choice; `status=all` (legacy) is read as empty. Task 7 links to `/posts?by=me`.

Decisions (spec 1.5):
- `type PostedBy = 'Myself' | 'Anyone' | 'Engineer' | 'Healthcare Professional'`; `POSTED_BY_TO_PARAM.Myself = 'me'`; `mineOnly = by === 'me' || searchParams.get('mine') === 'true'`. Changing Posted by writes `by` and deletes `mine`.
- `SegmentedControl` shows four options in the order **Myself · Anyone · Engineer · Clinician** (`grid-cols-4`; `t('posts.postedByOptions.myself')` = en "Myself", tr "Ben", es "Yo", nl "Ikzelf", pt "Eu"), and it moves to the **top** of `FilterSidebar`, above Domain.
- Status chips: `''` → `t('posts.allStatuses')` (default, first), `'open'` → `t('posts.status.open')`, then `statusValues`. The request sends `status` only when it is non-empty and not `'all'`. `hasActiveFilters`/`activeFilterCount` ignore `status=all`.
- `PageHeader` no longer switches title in mine mode and the "View full directory" link is removed. The list keeps its mine-mode badge and delete buttons.
- While `Myself` is selected, the save-search action is not offered.

- [ ] **Step 1: Write the failing tests** (replace `opens on posts still looking for a partner…`; keep the rest)

```tsx
it('opens on every status, with Open one choice away', async () => {
  renderAt('/posts')
  await screen.findByText('Prototype A')
  expect(lastListRequest()).not.toContain('status=')
  fireEvent.click(within(screen.getByRole('complementary')).getByRole('button', { name: 'Open' }))
  await waitFor(() => expect(lastListRequest()).toContain('status=open'))
})

it('still honours old links that asked for every status', async () => {
  renderAt('/posts?status=all')
  await screen.findByText('Prototype A')
  expect(lastListRequest()).not.toContain('status=')
})

it('lists my posts when Posted by is Myself, and keeps old ?mine=true links working', async () => {
  renderAt('/posts?by=me')
  await screen.findByText('Prototype A')
  expect(lastListRequest()).toContain('mine=true')
  renderAt('/posts?mine=true&status=draft')
  await waitFor(() => expect(lastListRequest()).toMatch(/mine=true.*status=draft|status=draft.*mine=true/))
})

it('puts Posted by first, Myself first within it', async () => {
  renderAt('/posts')
  await screen.findByText('Prototype A')
  const sidebar = within(screen.getByRole('complementary'))
  const postedBy = sidebar.getByText(i18n.t('posts.postedBy'))
  const domain = sidebar.getByText(i18n.t('posts.domain'))
  expect(postedBy.compareDocumentPosition(domain) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  const choices = ['Myself', 'Anyone', 'Engineer', 'Clinician'].map(name => sidebar.getByRole('button', { name }))
  choices.slice(1).forEach((el, i) =>
    expect(choices[i].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy())
})

it('writes by=me and drops the legacy mine flag when Myself is chosen', async () => {
  renderAt('/posts?mine=true')
  await screen.findByText('Prototype A')
  fireEvent.click(screen.getByRole('button', { name: 'Anyone' }))
  await waitFor(() => expect(screen.getByTestId('search').textContent).not.toContain('mine='))
  fireEvent.click(screen.getByRole('button', { name: 'Myself' }))
  await waitFor(() => expect(screen.getByTestId('search').textContent).toContain('by=me'))
})

it('does not offer to save a search of my own posts', async () => {
  renderAt('/posts?by=me')
  await screen.findByText('Prototype A')
  expect(screen.queryByRole('button', { name: i18n.t('posts.saveSearch') })).not.toBeInTheDocument()
})

it('has no separate "View full directory" switch', async () => {
  renderAt('/posts?by=me')
  await screen.findByText('Prototype A')
  expect(screen.queryByText(/View full directory/)).not.toBeInTheDocument()
})
```

Import `i18n` from `'../i18n'` and `within` from Testing Library. Use the real key for the save-search button (grep `saveSearch` in `PostListPage.tsx`).

- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/tests/PostListPage.test.tsx`.
- [ ] **Step 3: Implement** the decisions above.
- [ ] **Step 4: Run** the file plus `src/tests/i18nParity.test.ts` — Expected: PASS.
- [ ] **Step 5: Commit** — "Post list: Myself in Posted by, filter on top, all statuses by default"

---

### Task 7: Dashboard fits one laptop screen and links to Myself

**Files:**
- Modify: `frontend/src/pages/dashboard/DashboardPage.tsx`
- Test: `frontend/src/tests/DashboardCounts.test.tsx`

**Interfaces:**
- Consumes: Task 6's `by=me` URL contract.

Decisions (spec 1.4):
- Recent posts "View all" → `` `${ROUTES.POSTS}?by=me` ``; the drafts link → `` `${ROUTES.POSTS}?by=me&status=draft` ``.
- Header block: `h1`/`h2` from `text-4xl sm:text-6xl` to `text-3xl sm:text-5xl`; tagline margin `mt-10` → `mt-6`; button wrapper `mt-14` → `mt-8`. Then tighten any other top padding/margins on the page until the acceptance check in Task 9 passes. Do not shrink body text.

- [ ] **Step 1: Write the failing test**

```tsx
it('sends View all and Drafts to the post list filtered to my posts', async () => {
  // existing render helper; mock a drafts total > 0
  expect(await screen.findByRole('link', { name: /View all/ })).toHaveAttribute('href', '/posts?by=me')
  expect(screen.getByRole('link', { name: /draft/i })).toHaveAttribute('href', '/posts?by=me&status=draft')
})
```

- [ ] **Step 2: Run to verify it fails** — `npx vitest run src/tests/DashboardCounts.test.tsx`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — "Dashboard: smaller header, View all opens my posts"

---

### Task 8: Pin the "Open shows nothing" report

**Files:**
- Test: `backend/tests/` — the existing post list test file (find it with `grep -l "listPosts\|status=open" backend/tests`)

After the meeting, with the admin account, `status=open` showed nothing while "All statuses" showed 36 posts. Reading `buildListQuery` and `expireDuePosts` (`backend/services/postService.ts:96-200`), `open` = `active` + `meeting_scheduled`, and posts whose expiry date passed become `expired` on the next read — so cleaned-up test posts that were expired, drafts or partner-found explain the report. This task proves the filter itself works.

- [ ] **Step 1: Write the test** — seed one `active` post with a future `expiryDate`, one `active` post with a past `expiryDate`, one `partner_found` post; `GET /api/posts?status=open` as an admin returns exactly the first one; the past-dated one comes back as `expired` without the filter.
- [ ] **Step 2: Run** — `cd backend && npx vitest run tests/<file>` — Expected: PASS. **If it fails, stop and report: it is a real bug, fix it in this task with the test as proof.**
- [ ] **Step 3: Commit** — "Test that the Open filter returns active and scheduled posts only"

---

### Task 9: Whole-branch verification

- [ ] **Step 1:** `cd frontend && npm test` — Expected: all suites PASS.
- [ ] **Step 2:** `cd frontend && npm run build` — Expected: no TypeScript errors, build succeeds.
- [ ] **Step 3: Manual check** (`npm run dev` in `frontend/` and backend running; use the `run` skill or a browser):
  - 1366×768, English: the dashboard shows header, Recent posts and footer without scrolling. If not: more than 2.5 recent posts must be visible.
  - 1280px wide, **Turkish**, signed in as admin: navbar links, avatar and language menu all visible, nothing wraps or overflows.
  - Landing signed in: account menu → Sign out works. Scroll down: header turns solid.
  - From `/dashboard`, click Trust: lands on the Structured collaboration section, title not hidden under the header. Same for How it works.
  - 375px wide, guest and member: hamburger opens, About reachable, member can sign out.
- [ ] **Step 4:** Report the results of each manual check (pass/fail with a note) in the PR description. Do not open the PR until all automatic checks pass.
