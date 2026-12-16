import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { HEALTH_DOMAIN_GROUPS, postDomains } from '../../constants/domains'
import {
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Grid2X2,
  Sparkles,
  List,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import api from '../../lib/api'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { Skeleton, SkeletonLine, SkeletonPill } from '../../components/ui/Skeleton'
import FilterCombobox from '../../components/ui/FilterCombobox'
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState as UiEmptyState,
  FieldLabel,
  IconButton,
  SectionCard,
  TextInput,
} from '../../components/ui'
import { ROUTES, postDetail } from '../../constants/routes'
import { useAuthStore } from '../../store/authStore'
import { usePostStore } from '../../store/postStore'
import { useSmartSuggestions } from '../../lib/gemini'
import { usePostList } from '../../hooks/usePostList'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { useUrlBackedText } from '../../hooks/useUrlBackedText'
import type { PostSort } from '../../lib/postsApi'
import { CITIES, COUNTRIES } from '../../data/locations'
import { computeMatchReasons, getCombinedMatchScore } from '../../utils/matchPosts'
import PostStatusBadge from '../../components/posts/PostStatusBadge'
import GiveFeedbackButton from '../../components/posts/GiveFeedbackButton'
import type { Post, PostAuthorRole, PostStatus, ProjectStage } from '../../types/post.types'

/** "Myself" is how you find your own posts: the directory and "my posts" are one list with one filter. */
type PostedBy = 'Myself' | 'Anyone' | 'Engineer' | 'Healthcare Professional'
const POSTED_BY_OPTIONS: PostedBy[] = ['Myself', 'Anyone', 'Engineer', 'Healthcare Professional']

const POSTED_BY_TO_PARAM: Record<PostedBy, string> = { Myself: 'me', Anyone: '', Engineer: 'engineer', 'Healthcare Professional': 'clinician' }
const POSTED_BY_FROM_PARAM: Record<string, PostedBy> = { me: 'Myself', engineer: 'Engineer', clinician: 'Healthcare Professional' }

function postedByShortLabel(t: TFunction, value: PostedBy): string {
  if (value === 'Myself') return t('posts.postedByOptions.myself')
  if (value === 'Engineer') return t('posts.postedByOptions.engineer')
  if (value === 'Healthcare Professional') return t('posts.postedByOptions.clinician')
  return t('posts.postedByOptions.anyone')
}
type SortMode = 'best' | 'recent' | 'oldest' | 'expiring'
const SORT_TO_SERVER: Record<SortMode, PostSort> = { best: 'relevance', recent: 'newest', oldest: 'oldest', expiring: 'expiring' }
// Places offered while typing a location; the list no longer holds every post to collect them from.
// A Set: some names are both a country and a city (Singapore), and duplicate options share a React key.
const LOCATION_SUGGESTIONS = [...new Set([...COUNTRIES, ...CITIES])]
type ViewMode = 'list' | 'grid'
const POSTS_PER_PAGE = 5

interface DirectoryPost {
  id: string
  initials: string
  /** Why it suits the viewer (highlighted), then its domains. The status is shown on its own. */
  tags: { label: string; kind: 'match' | 'domain'; english?: boolean }[]
  title: string
  description: string
  author: string
  location: string
  daysLeft?: string
  stage: string
  type: string
  commitment: string
  domain: string
  domains: string[]
  projectStage: ProjectStage
  status: PostStatus
  authorRole: PostAuthorRole
  country: string
  city: string
  expiryDate: string
  createdAt: string
  matchScore: number
  aiReason?: string
  hasAI: boolean
}

const stageValues: ProjectStage[] = ['idea', 'concept_validation', 'prototype', 'pilot', 'pre_deployment']
const statusValues: PostStatus[] = ['active', 'meeting_scheduled', 'partner_found', 'expired', 'draft']
/** Old links used status=all for "every status"; every status is now the default (empty). */
const LEGACY_STATUS_ALL = 'all'
/** Posts still looking for a partner (active and meeting scheduled), resolved by the server. */
const STATUS_OPEN = 'open'

export default function PostListPage() {
  const { t } = useTranslation()
  const { user } = useAuthStore()
  const { remove } = usePostStore()
  const { suggestions, isLoading: isMatching, load: loadSmartSuggestions, reset: resetSmartSuggestions } = useSmartSuggestions()
  // Filters and page live in the URL, so returning from a post, reloading or sharing the
  // link keeps them. Updates replace the history entry so Back leaves the list, not each keystroke.
  const [searchParams, setSearchParams] = useSearchParams()
  const urlSearch = searchParams.get('q') ?? ''
  const domain = searchParams.get('domain') ?? ''
  const stage = searchParams.get('stage') ?? ''
  const rawStatus = searchParams.get('status') ?? ''
  const status = rawStatus === LEGACY_STATUS_ALL ? '' : rawStatus
  // ?mine=true is the older spelling of by=me and still arrives from bookmarks and notifications.
  const postedBy = searchParams.get('mine') === 'true' ? 'Myself' : POSTED_BY_FROM_PARAM[searchParams.get('by') ?? ''] ?? 'Anyone'
  const urlLocation = searchParams.get('loc') ?? ''
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  // React Router hands the updater the params of the last render, so two updates in one
  // tick would drop the first; read and write through a ref that always holds the latest.
  const latestParams = useRef(searchParams)
  latestParams.current = searchParams
  const updateParams = (changes: Record<string, string>, keepPage = false) => {
    const next = new URLSearchParams(latestParams.current)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!keepPage) next.delete('page')
    latestParams.current = next
    setSearchParams(next, { replace: true })
  }
  // The two text fields keep their own text so fast typing never waits on the URL (see useUrlBackedText).
  const [search, setSearch] = useUrlBackedText(urlSearch, value => updateParams({ q: value }))
  const [location, setLocation] = useUrlBackedText(urlLocation, value => updateParams({ loc: value }))
  const setDomain = (value: string) => updateParams({ domain: value })
  const setStage = (value: string) => updateParams({ stage: value })
  const setStatus = (value: string) => updateParams({ status: value })
  const setPostedBy = (value: PostedBy) => updateParams({ by: POSTED_BY_TO_PARAM[value], mine: '' })
  const setPage = (value: number) => updateParams({ page: value > 1 ? String(value) : '' }, true)
  const [sort, setSort] = useState<SortMode>(() => (localStorage.getItem('postList_sort') as SortMode) ?? 'best')
  const [viewMode, setViewMode] = useState<ViewMode>(() => (localStorage.getItem('postList_view') as ViewMode) ?? 'list')
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null)
  const [postToDelete, setPostToDelete] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [saveSearchName, setSaveSearchName] = useState<string | null>(null)
  const [saveSearchBusy, setSaveSearchBusy] = useState(false)
  const [saveSearchError, setSaveSearchError] = useState<string | null>(null)
  const [savedSearchName, setSavedSearchName] = useState<string | null>(null)
  const [filterOpen, setFilterOpen] = useState(false)
  const mineOnly = postedBy === 'Myself'

  // The server filters, sorts and pages; typing is debounced so one request goes out when the user pauses.
  const debouncedSearch = useDebouncedValue(search.trim(), 300)
  const debouncedLocation = useDebouncedValue(location.trim(), 300)
  // Every status shows by default (posts in a meeting or already partnered are still worth
  // seeing); "Open" narrows the list to posts still looking for a partner.
  const requestStatus = status || undefined
  const listQuery = usePostList({
    page,
    limit: POSTS_PER_PAGE,
    mine: mineOnly,
    search: debouncedSearch,
    location: debouncedLocation,
    domain,
    projectStage: stage,
    status: requestStatus,
    authorRole: postedBy === 'Engineer' ? 'engineer' : postedBy === 'Healthcare Professional' ? 'healthcare_professional' : undefined,
    sort: SORT_TO_SERVER[sort],
  })
  const pagePosts = useMemo(() => listQuery.data?.posts ?? [], [listQuery.data])
  const totalPosts = listQuery.data?.total ?? 0
  const totalPages = Math.max(1, listQuery.data?.pages ?? 1)

  // A page number from an old link (or after the last post on the last page was deleted) must not leave an empty page.
  useEffect(() => {
    const pages = listQuery.data?.pages ?? 0
    if (pages > 0 && page > pages) setPage(pages)
    // setPage writes through a ref to the latest params, so it is safe to leave out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listQuery.data, page])

  // AI explanations are only requested for the posts on screen.
  useEffect(() => {
    if (!user || pagePosts.length === 0) {
      resetSmartSuggestions()
      return
    }
    loadSmartSuggestions(user, pagePosts)
  }, [loadSmartSuggestions, pagePosts, resetSmartSuggestions, user])

  const hasActiveFilters = Boolean(search.trim() || domain || stage || status || location.trim() || postedBy !== 'Anyone')
  const activeFilterCount = [domain, stage, status, location.trim(), postedBy !== 'Anyone' ? postedBy : ''].filter(Boolean).length

  const directoryPosts = useMemo(
    () => pagePosts.map(post => toDirectoryPost(post, user, t, suggestions.get(post.id))),
    [pagePosts, suggestions, t, user],
  )

  const clearFilters = () => {
    updateParams({ q: '', domain: '', stage: '', status: '', by: '', mine: '', loc: '' })
  }

  const openSaveSearch = () => {
    const filterParts: string[] = []
    if (domain) filterParts.push(domain)
    if (stage) filterParts.push(t(`posts.stage.${stage}`, { defaultValue: stage }))
    if (postedBy !== 'Anyone') filterParts.push(postedByShortLabel(t, postedBy))
    if (location.trim()) filterParts.push(location.trim())
    if (search.trim()) filterParts.push(`"${search.trim()}"`)
    setSaveSearchError(null)
    setSaveSearchName(filterParts.length > 0 ? filterParts.join(' · ') : t('posts.saveSearchDefaultName'))
  }

  const saveCurrentSearch = async () => {
    const name = saveSearchName?.trim()
    if (!name) return
    setSaveSearchBusy(true)
    setSaveSearchError(null)
    try {
      await api.post('/saved-searches', {
        name,
        filters: {
          domain: domain || undefined,
          expertise: search.trim() || undefined,
          city: location.trim() || undefined,
          projectStage: stage || undefined,
          authorRole: postedBy === 'Engineer' ? 'engineer' : postedBy === 'Healthcare Professional' ? 'healthcare_professional' : undefined,
        },
      })
      setSaveSearchName(null)
      setSavedSearchName(name)
    } catch {
      setSaveSearchError(t('posts.saveSearchError'))
    } finally {
      setSaveSearchBusy(false)
    }
  }

  useEffect(() => {
    setSavedSearchName(null)
  }, [domain, location, postedBy, search, stage])

  const requestDeletePost = (postId: string) => {
    setDeleteError(null)
    setPostToDelete(postId)
  }

  const deletePost = async () => {
    if (!postToDelete) return
    setDeletingPostId(postToDelete)
    setDeleteError(null)
    try {
      await remove(postToDelete)
      setPostToDelete(null)
    } catch {
      setDeleteError(t('posts.deleteError'))
    } finally {
      setDeletingPostId(null)
    }
  }

  const locationSuggestions = LOCATION_SUGGESTIONS

  return (
    <main
      className="min-h-screen bg-[var(--bg)] text-[var(--text)]"
      style={{
        '--bg': '#F3F4F6',
        '--surface': '#ffffff',
        '--primary': '#36213E',
        '--accent': '#8AC6D0',
        '--accent-soft': '#E8F4F7',
        '--text': '#36213E',
        '--muted': '#6F6878',
        '--border': '#E3E7EC',
        '--tag-bg': '#EEF0F3',
        '--tag-text': '#6F6878',
      } as CSSProperties}
    >
      <div className="mx-auto w-full px-4 sm:px-8 pb-16 pt-[70px]" style={{ maxWidth: 1760 }}>
        <PageHeader search={search} onSearch={setSearch} />

        {/* Mobile filter toggle — only visible below the CSS breakpoint where
            .directory-body-grid collapses to 1 column (≤1280px = Tailwind xl) */}
        <div className="mb-4 flex items-center gap-3 xl:hidden">
          <button
            type="button"
            onClick={() => setFilterOpen(o => !o)}
            className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-white px-4 py-2.5 text-sm font-black text-[var(--primary)] shadow-sm transition hover:border-[var(--accent)]"
          >
            <SlidersHorizontal size={15} />
            {t('posts.filters')}
            {activeFilterCount > 0 && (
              <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--primary)] px-1 text-xs font-black text-white">
                {activeFilterCount}
              </span>
            )}
            <ChevronDown
              size={14}
              className={`transition-transform duration-200 ${filterOpen ? 'rotate-180' : ''}`}
            />
          </button>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-bold text-[var(--muted)] transition hover:text-[var(--primary)]"
            >
              {t('posts.clearAll')}
            </button>
          )}
        </div>

        <section className="directory-body-grid grid grid-cols-1 gap-8">
          <FilterSidebar
            domain={domain}
            stage={stage}
            status={status}
            postedBy={postedBy}
            location={location}
            locationSuggestions={locationSuggestions}
            hasActiveFilters={hasActiveFilters}
            onDomain={setDomain}
            onStage={setStage}
            onStatus={setStatus}
            onPostedBy={setPostededBySafe(setPostedBy)}
            onLocation={setLocation}
            onClear={clearFilters}
            open={filterOpen}
          />
          <div className="min-w-0">
            {/* A saved search tells you about other people's new posts; one of your own posts makes no sense. */}
            {hasActiveFilters && user && !mineOnly && (
              <div className="mb-4 flex flex-wrap items-center justify-end gap-3">
                {savedSearchName && (
                  <p role="status" className="text-xs font-semibold text-hai-plum">
                    {t('posts.saveSearchSuccess', { name: savedSearchName })}
                  </p>
                )}
                <button
                  type="button"
                  onClick={openSaveSearch}
                  className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-white px-4 py-2 text-xs font-black text-hai-plum hover:bg-hai-mint/30 transition-colors"
                >
                  <Bookmark size={13} />
                  {t('posts.saveSearch')}
                </button>
              </div>
            )}
            <PostList
              posts={directoryPosts}
              totalPosts={totalPosts}
              mineOnly={mineOnly}
              isLoading={listQuery.isPending}
              isError={listQuery.isError}
              onRetry={() => { void listQuery.refetch() }}
              isMatching={isMatching}
              aiError={Boolean(user && !isMatching && pagePosts.length > 0 && suggestions.size === 0)}
              hasActiveFilters={hasActiveFilters}
              sort={sort}
              viewMode={viewMode}
              onSort={v => { setSort(v); setPage(1); localStorage.setItem('postList_sort', v) }}
              onViewMode={v => { setViewMode(v); setPage(1); localStorage.setItem('postList_view', v) }}
              onClear={clearFilters}
              page={Math.min(page, totalPages)}
              totalPages={totalPages}
              onPage={setPage}
              onDelete={requestDeletePost}
              deletingPostId={deletingPostId}
            />
          </div>
        </section>
      </div>

      {saveSearchName !== null && (
        <ConfirmDialog
          title={t('posts.saveSearch')}
          confirmLabel={saveSearchBusy ? t('common.loading') : t('common.save')}
          cancelLabel={t('common.cancel')}
          onConfirm={saveCurrentSearch}
          onCancel={() => setSaveSearchName(null)}
          busy={saveSearchBusy}
          confirmDisabled={!saveSearchName.trim()}
          error={saveSearchError}
        >
          <label htmlFor="save-search-name" className="block">{t('posts.saveSearchPromptTitle')}</label>
          <input
            id="save-search-name"
            value={saveSearchName}
            onChange={e => setSaveSearchName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && saveSearchName.trim() && !saveSearchBusy) saveCurrentSearch() }}
            maxLength={80}
            className="w-full rounded-xl border border-line-strong bg-white px-4 py-2.5 text-sm text-hai-plum outline-none focus:border-hai-plum"
          />
        </ConfirmDialog>
      )}

      {postToDelete && (
        <ConfirmDialog
          title={t('posts.delete')}
          confirmLabel={deletingPostId ? t('common.loading') : t('common.delete')}
          cancelLabel={t('common.cancel')}
          onConfirm={deletePost}
          onCancel={() => setPostToDelete(null)}
          busy={deletingPostId !== null}
          error={deleteError}
        >
          <p className="font-black text-hai-plum">{pagePosts.find(p => p.id === postToDelete)?.title}</p>
          <p>{t('posts.confirmDelete')}</p>
        </ConfirmDialog>
      )}
    </main>
  )
}

function setPostededBySafe(setter: (value: PostedBy) => void) {
  return (value: PostedBy) => setter(value)
}

function PageHeader({ search, onSearch }: { search: string; onSearch: (value: string) => void }) {
  const { t } = useTranslation()
  return (
    <header className="mb-[52px]">
      <div className="mb-5 inline-flex items-center gap-3 text-xs font-black uppercase tracking-[0.16em] text-[var(--muted)]">
        <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
        {t('posts.heroBadgeAll')}
      </div>

      <div className="directory-header-grid grid grid-cols-1 gap-10 xl:items-end">
        <div>
          <h1 className="font-headline text-4xl sm:text-6xl font-black leading-tight tracking-normal text-[var(--primary)] md:text-7xl">
            {t('posts.heroTitleAll')}
          </h1>
          <p className="mt-5 text-lg font-semibold leading-8 text-[var(--muted)]">
            {t('posts.heroDescAll')}
          </p>
        </div>

        <SearchAndAction value={search} onChange={onSearch} />
      </div>
    </header>
  )
}

function SearchAndAction({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation()
  return (
    <div className="flex items-center gap-4 max-sm:flex-col max-sm:items-stretch">
      <div className="relative min-w-0 flex-1">
        <span className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-ink-muted">
          <Search size={22} />
        </span>
        <input
          type="search"
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={t('posts.searchPlaceholder')}
          className="w-full rounded-full border border-transparent bg-surface-muted py-5 pl-14 pr-6 text-base font-semibold text-[var(--text)] outline-none transition placeholder:text-ink-muted hover:border-[var(--border)] hover:bg-white focus:border-[var(--accent)] focus:bg-white"
        />
      </div>

      <ButtonLink
        to={ROUTES.POST_CREATE}
        variant="primary"
        size="md"
        icon={<Plus size={16} strokeWidth={2.6} />}
        className="shrink-0 py-5 px-7 text-sm"
      >
        {t('dashboard.postOpportunity')}
      </ButtonLink>
    </div>
  )
}

function FilterSidebar({
  domain,
  stage,
  status,
  postedBy,
  location,
  locationSuggestions,
  hasActiveFilters,
  onDomain,
  onStage,
  onStatus,
  onPostedBy,
  onLocation,
  onClear,
  open = true,
}: {
  domain: string
  stage: string
  status: string
  postedBy: PostedBy
  location: string
  locationSuggestions: string[]
  hasActiveFilters: boolean
  onDomain: (value: string) => void
  onStage: (value: string) => void
  onStatus: (value: string) => void
  onPostedBy: (value: PostedBy) => void
  onLocation: (value: string) => void
  onClear: () => void
  /** Controlled by mobile toggle; always visible on xl+ via CSS */
  open?: boolean
}) {
  const { t } = useTranslation()
  const domainLabelId = useId()
  return (
    // On desktop (≥1281px, .directory-body-grid is 2-col) the sidebar is always
    // in view. Below that breakpoint it collapses to a toggle-driven panel.
    // We use `xl-filter:block` to mirror the custom Tailwind breakpoint added in
    // tailwind.config.js. Until then, `hidden` is overridden by the open flag.
    <aside className={`lg:self-start ${open ? 'block' : 'hidden xl:block'}`}>
      <Card padding="md" className="rounded-[28px] border-[var(--border)] shadow-[0_30px_80px_-66px_rgba(45,24,56,0.65)]">
      <div className="mb-9 flex items-center justify-between">
        <div className="flex items-center gap-3 text-xs font-black uppercase tracking-[0.16em] text-[var(--primary)]">
          <SlidersHorizontal size={15} />
          {t('posts.filters')}
        </div>
      </div>

      <div className="divide-y divide-[var(--border)] [&>*]:py-7 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">
        <SegmentedControl active={postedBy} onChange={onPostedBy} />
        {/* Site-styled, searchable controls: the browser's own dropdowns looked different on every
            machine and could not be searched (survey N28). */}
        <div>
          <FilterLabel id={domainLabelId}>{t('posts.domain')}</FilterLabel>
          <FilterCombobox
            labelledBy={domainLabelId}
            value={domain}
            onChange={onDomain}
            allLabel={t('posts.allDomains')}
            groups={HEALTH_DOMAIN_GROUPS.map(group => ({
              label: t(`posts.form.domainGroups.${group.id}`),
              options: group.domains.map(name => ({ value: name, label: name })),
            }))}
            searchPlaceholder={t('posts.form.domainSearch')}
            noResults={query => t('common.select.noResults', { query })}
            optionLang="en"
          />
        </div>
        <ChipGroup
          label={t('posts.stageFilterLabel')}
          value={stage}
          onChange={onStage}
          options={[{ value: '', label: t('posts.allStages') }, ...stageValues.map(value => ({ value, label: t(`posts.stage.${value}`) }))]}
        />
        <ChipGroup
          label={t('posts.statusFilterLabel')}
          value={status}
          onChange={onStatus}
          options={[
            { value: '', label: t('posts.allStatuses') },
            { value: STATUS_OPEN, label: t('posts.status.open') },
            ...statusValues.map(value => ({ value, label: t(`posts.status.${value}`) })),
          ]}
        />
        <div>
          <FilterLabel>{t('posts.location')}</FilterLabel>
          <div className="overflow-hidden rounded-[14px] border border-[var(--border)] bg-white">
            {location && (
              <div className="border-b border-[var(--border)] px-4 py-2.5">
                <button
                  onClick={() => onLocation('')}
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--tag-bg)] px-3 py-1 text-xs font-black text-[var(--tag-text)] transition hover:text-[var(--primary)]"
                >
                  {t('posts.nearMe', { location })}
                  <span className="text-sm">×</span>
                </button>
              </div>
            )}
            <div className="relative">
              <TextInput
                value={location}
                onChange={event => onLocation(event.target.value)}
                placeholder={t('posts.searchLocationPlaceholder')}
                list="location-suggestions"
                autoComplete="off"
                className="h-12 rounded-none border-0 text-[var(--text)]"
              />
              <datalist id="location-suggestions">
                {locationSuggestions.map(s => <option key={s} value={s} />)}
              </datalist>
            </div>
          </div>
        </div>
      </div>

      {hasActiveFilters && (
        <div className="mt-10 border-t border-[var(--border)] pt-7">
          <Button onClick={onClear} variant="ghost" size="sm" icon={<RotateCcw size={17} />} className="-ml-4 text-[var(--muted)] hover:text-[var(--primary)]">
            {t('posts.clearFilters')}
          </Button>
        </div>
      )}
      </Card>
    </aside>
  )
}

/** A short list of choices shown at once: one click instead of opening a dropdown. */
function ChipGroup({ label, value, onChange, options }: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}) {
  const labelId = useId()
  return (
    <div>
      <FilterLabel id={labelId}>{label}</FilterLabel>
      <div role="group" aria-labelledby={labelId} className="flex flex-wrap gap-2">
        {options.map(option => {
          const selected = option.value === value
          return (
            <button
              key={option.value || '__default'}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(option.value)}
              className={`rounded-full border px-3.5 py-2 text-xs font-black transition ${
                selected
                  ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
                  : 'border-[var(--border)] bg-white text-[var(--text)] hover:border-[var(--accent)]'
              }`}
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function FilterLabel({ children, id }: { children: ReactNode; id?: string }) {
  return <FieldLabel id={id} className="text-[var(--muted)]">{children}</FieldLabel>
}

function SegmentedControl({ active, onChange }: { active: PostedBy; onChange: (value: PostedBy) => void }) {
  const { t } = useTranslation()
  return (
    <div>
      <FilterLabel>{t('posts.postedBy')}</FilterLabel>
      <div className="grid grid-cols-4 rounded-[14px] border border-[var(--border)] bg-white p-1" style={{ height: 46 }}>
        {POSTED_BY_OPTIONS.map(item => (
          <button
            key={item}
            onClick={() => onChange(item)}
            aria-pressed={active === item}
            title={postedByShortLabel(t, item)}
            className={`rounded-[11px] text-xs font-black transition ${
              active === item
                ? 'bg-[var(--primary)] text-white shadow-[0_10px_24px_-16px_rgba(45,24,56,0.8)]'
                : 'text-[var(--text)] hover:bg-[var(--tag-bg)]'
            }`}
          >
            {postedByShortLabel(t, item)}
          </button>
        ))}
      </div>
    </div>
  )
}

function PostList({
  posts,
  totalPosts,
  mineOnly,
  isLoading,
  isError,
  onRetry,
  isMatching,
  aiError,
  hasActiveFilters,
  sort,
  viewMode,
  onSort,
  onViewMode,
  onClear,
  page,
  totalPages,
  onPage,
  onDelete,
  deletingPostId,
}: {
  posts: DirectoryPost[]
  totalPosts: number
  mineOnly: boolean
  isLoading: boolean
  isError: boolean
  onRetry: () => void
  isMatching: boolean
  aiError: boolean
  hasActiveFilters: boolean
  sort: SortMode
  viewMode: ViewMode
  onSort: (value: SortMode) => void
  onViewMode: (value: ViewMode) => void
  onClear: () => void
  page: number
  totalPages: number
  onPage: (page: number) => void
  onDelete: (postId: string) => void
  deletingPostId: string | null
}) {
  const { t } = useTranslation()
  return (
    <SectionCard className="border-[var(--border)] shadow-[0_30px_80px_-66px_rgba(45,24,56,0.65)]">
      <div className="border-b border-[var(--border)] px-7 py-5">
        {/* Wraps on phones: count badge, sort and view buttons ran 49px off a 360px screen. */}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <div>
            <div className="text-base font-black text-[var(--muted)]">
              {isLoading ? t('posts.loadingOpportunities') : mineOnly ? t('posts.postsFoundCount', { count: totalPosts }) : t('posts.opportunitiesFoundCount', { count: totalPosts })}
            </div>
            {mineOnly ? (
              <Badge variant="soft" className="mt-2 py-2" icon={<FileText size={14} />}>
                {t('posts.yourPublishedDraft')}
              </Badge>
            ) : (
              <Badge variant={aiError ? 'soft' : 'ai'} className="mt-2 py-2" icon={<Sparkles size={14} />}>
                {isMatching ? t('posts.aiMatchingInProgress') : aiError ? t('posts.aiFallbackActive') : t('posts.aiRankedForProfile')}
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="flex items-center gap-3 text-sm font-black text-[var(--muted)]">
              <span>{t('meetingsPage.sortBy')}</span>
              <div className="relative">
                <select
                  value={sort}
                  onChange={event => onSort(event.target.value as SortMode)}
                  className="appearance-none bg-transparent pr-6 text-[var(--text)] outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                >
                  <option value="best">{t('posts.sort.best')}</option>
                  <option value="recent">{t('posts.sort.recent')}</option>
                  <option value="oldest">{t('posts.sort.oldest')}</option>
                  <option value="expiring">{t('posts.sort.expiring')}</option>
                </select>
                <ChevronDown size={15} className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2" />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <IconButton
                label={t('posts.gridView')}
                aria-pressed={viewMode === 'grid'}
                onClick={() => onViewMode('grid')}
                icon={<Grid2X2 size={17} />}
                variant={viewMode === 'grid' ? 'soft' : 'ghost'}
                size="sm"
                className={viewMode === 'grid' ? 'bg-[var(--accent-soft)] text-[var(--primary)]' : 'text-[var(--muted)] hover:bg-[var(--tag-bg)] hover:text-[var(--primary)]'}
              />
              <IconButton
                label={t('posts.listView')}
                aria-pressed={viewMode === 'list'}
                onClick={() => onViewMode('list')}
                icon={<List size={18} />}
                variant={viewMode === 'list' ? 'soft' : 'ghost'}
                size="sm"
                className={viewMode === 'list' ? 'bg-[var(--accent-soft)] text-[var(--primary)]' : 'text-[var(--muted)] hover:bg-[var(--tag-bg)] hover:text-[var(--primary)]'}
              />
            </div>
          </div>
        </div>
      </div>

      {isLoading ? (
        <PostListSkeleton />
      ) : isError ? (
        <div role="alert" className="flex flex-col items-center gap-4 px-7 py-16 text-center">
          <p className="text-base font-bold text-red-700">{t('posts.loadError')}</p>
          <Button
            onClick={onRetry}
            variant="outline"
            size="sm"
            icon={<RotateCcw size={14} />}
            className="border-[var(--border)] text-[var(--primary)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]"
          >
            {t('postDetail.tryAgain')}
          </Button>
        </div>
      ) : totalPosts === 0 && !hasActiveFilters ? (
        <DirectoryEmptyState mineOnly={mineOnly} />
      ) : totalPosts === 0 ? (
        <div className="flex flex-col items-center gap-4 px-7 py-16 text-center">
          <p className="text-base font-semibold text-[var(--muted)]">{t('posts.noMatchFilters')}</p>
          <Button
            onClick={onClear}
            variant="outline"
            size="sm"
            icon={<RotateCcw size={14} />}
            className="border-[var(--border)] text-[var(--primary)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]"
          >
            {t('posts.resetFilters')}
          </Button>
        </div>
      ) : (
        <>
          <div className={viewMode === 'grid' ? 'md:grid md:grid-cols-2' : ''}>
            {posts.map((post, index) => (
              <PostRow
                key={post.id}
                post={post}
                isLast={index === posts.length - 1}
                compact={viewMode === 'grid'}
                mineOnly={mineOnly}
                onDelete={onDelete}
                isDeleting={deletingPostId === post.id}
              />
            ))}
          </div>
          <Pagination
            page={page}
            totalPages={totalPages}
            totalPosts={totalPosts}
            onPage={onPage}
          />
        </>
      )}
    </SectionCard>
  )
}

function PostListSkeleton() {
  return (
    <div>
      {Array.from({ length: 3 }).map((_, i) => (
        <div
          key={i}
          className="post-row border-b border-[var(--border)] last:border-b-0"
          style={{ minHeight: 246, padding: '32px 28px' }}
        >
          <div style={{ paddingTop: 54 }}>
            <Skeleton width={42} height={42} rounded="full" />
          </div>
          <div className="min-w-0 space-y-4 pt-1">
            <SkeletonLine height={26} width="75%" />
            <SkeletonLine width="100%" />
            <SkeletonLine width="66%" />
            <div className="flex flex-wrap items-center gap-3 pt-3">
              <SkeletonPill height={16} width={96} />
              <SkeletonPill height={16} width={80} />
              <SkeletonPill height={22} width={64} />
              <SkeletonPill height={22} width={96} />
              <SkeletonPill height={22} width={80} />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

function DirectoryEmptyState({ mineOnly }: { mineOnly: boolean }) {
  const { t } = useTranslation()
  return (
    <UiEmptyState
      icon={<FileText size={28} strokeWidth={1.5} />}
      title={mineOnly ? t('posts.emptyState.postsTitle') : t('posts.emptyState.opportunitiesTitle')}
      description={mineOnly ? t('posts.emptyState.postsDesc') : t('posts.emptyState.opportunitiesDesc')}
      action={(
        <ButtonLink
          to={ROUTES.POST_CREATE}
          variant="primary"
          icon={<Plus size={16} strokeWidth={2.6} />}
        >
          {t('dashboard.postOpportunity')}
        </ButtonLink>
      )}
    />
  )
}

function PostRow({
  post,
  isLast,
  compact,
  mineOnly,
  onDelete,
  isDeleting,
}: {
  post: DirectoryPost
  isLast: boolean
  compact: boolean
  mineOnly: boolean
  onDelete: (postId: string) => void
  isDeleting: boolean
}) {
  const { t } = useTranslation()
  return (
    <article
      className={`post-row block transition hover:bg-hai-offwhite ${isLast ? '' : 'border-b border-[var(--border)]'}`}
      style={{ minHeight: compact ? 200 : 220, padding: '32px 28px' }}
    >
      <div style={{ paddingTop: compact ? 0 : 54 }}>
        <div
          className="flex shrink-0 items-center justify-center rounded-full bg-hai-teal-soft text-xs font-black tracking-[0.12em] text-[var(--primary)]"
          style={{ width: 42, height: 42 }}
        >
          {post.initials}
        </div>
      </div>

      <div className="min-w-0 pt-1">
        {/* The status used to be the last grey tag; Partner Found and Expired went unnoticed. */}
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <PostStatusBadge status={post.status} size="lg" />
          {post.matchScore > 0 && (
            <div className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-black uppercase tracking-[0.12em] ${post.hasAI ? 'bg-hai-plum text-white' : 'bg-hai-lime text-hai-plum'}`}>
              <Sparkles size={14} />
              {post.hasAI ? t('posts.aiMatch') : t('posts.profileMatch')} · {post.matchScore}%
            </div>
          )}
          {post.matchScore > 0 && post.aiReason && (
            <div className="rounded-full bg-hai-teal-soft px-4 py-2 text-xs font-black text-hai-plum">
              {post.aiReason}
            </div>
          )}
          {post.status === 'partner_found' && (
            <div className="ml-auto">
              <GiveFeedbackButton postId={post.id} />
            </div>
          )}
        </div>

        <Link to={postDetail(post.id)} className="group block">
          <h2 className="line-clamp-2 break-words font-headline text-2xl font-black leading-tight text-[var(--primary)] transition group-hover:text-hai-teal">{post.title}</h2>
          <p className="mt-4 max-w-[900px] break-words text-base font-semibold leading-6 text-[var(--muted)]">{post.description}</p>
        </Link>

        <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3 text-xs font-black text-[var(--muted)]">
          <span className="text-[var(--primary)]">{post.author}</span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin size={13} />
            {post.location}
          </span>
          {post.daysLeft && (
            <>
              <span className="text-line-strong">|</span>
              <span className="uppercase tracking-[0.12em]">{post.daysLeft}</span>
            </>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill label={post.stage} />
            <StatusPill label={post.type} />
            <StatusPill label={post.commitment} />
            {post.tags.map(tag => (
              <Tag key={`${tag.kind}-${tag.label}`} label={tag.label} highlight={tag.kind === 'match'} lang={tag.english ? 'en' : undefined} />
            ))}
          </div>
          {mineOnly && (
            <Button
              type="button"
              onClick={() => onDelete(post.id)}
              disabled={isDeleting}
              variant="outline"
              size="sm"
              icon={<Trash2 size={13} />}
              className="ml-auto h-8 border-[#F0C8CC] text-[#B64B55] hover:bg-[#F7EDEE]"
            >
              {isDeleting ? t('messagesPage.deleting') : t('common.delete')}
            </Button>
          )}
        </div>
      </div>
    </article>
  )
}

/**
 * Domain names stay English; `lang="en"` keeps the uppercase style from turning "Midwifery" into "MİDWİFERY".
 * Colour follows meaning: why a post suits the viewer is highlighted, every domain looks the same.
 * (A hand-picked list of names used to colour Cardiology or Neurology but not, say, Midwifery.)
 */
function Tag({ label, lang, highlight }: { label: string; lang?: string; highlight: boolean }) {
  return (
    <Badge
      lang={lang}
      variant={highlight ? 'soft' : 'neutral'}
      className={highlight ? 'bg-hai-teal-soft text-[var(--primary)]' : 'bg-[var(--tag-bg)] text-[var(--tag-text)]'}
    >
      {label}
    </Badge>
  )
}

function StatusPill({ label }: { label: string }) {
  return (
    <Badge variant="outline" className="border-[var(--border)] text-[var(--tag-text)]">
      {label}
    </Badge>
  )
}

function Pagination({
  page,
  totalPages,
  totalPosts,
  onPage,
}: {
  page: number
  totalPages: number
  totalPosts: number
  onPage: (page: number) => void
}) {
  const { t } = useTranslation()
  if (totalPages <= 1) return null

  const start = (page - 1) * POSTS_PER_PAGE + 1
  const end = Math.min(totalPosts, page * POSTS_PER_PAGE)

  return (
    <div className="flex flex-col gap-4 border-t border-[var(--border)] px-7 py-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="text-sm font-bold text-[var(--muted)]">
        {t('posts.showingRange', { start, end, total: totalPosts })}
      </div>
      <div className="flex items-center gap-2">
        <IconButton
          onClick={() => onPage(Math.max(1, page - 1))}
          disabled={page === 1}
          label={t('posts.prevPage')}
          icon={<ChevronLeft size={17} />}
          variant="outline"
          className="border-[var(--border)] text-[var(--primary)] hover:border-[var(--accent)]"
        />
        {buildPageRange(page, totalPages).map((item, i) =>
          item === '…' ? (
            <span key={`ellipsis-${i}`} className="flex h-10 w-6 items-center justify-center text-sm text-[var(--muted)]">…</span>
          ) : (
            <button
              key={item}
              onClick={() => onPage(item as number)}
              className={`flex h-10 min-w-10 items-center justify-center rounded-full px-3 text-sm font-black transition ${
                item === page
                  ? 'bg-[var(--primary)] text-white'
                  : 'border border-[var(--border)] bg-white text-[var(--primary)] hover:border-[var(--accent)]'
              }`}
            >
              {item}
            </button>
          ),
        )}
        <IconButton
          onClick={() => onPage(Math.min(totalPages, page + 1))}
          disabled={page === totalPages}
          label={t('posts.nextPage')}
          icon={<ChevronRight size={17} />}
          variant="outline"
          className="border-[var(--border)] text-[var(--primary)] hover:border-[var(--accent)]"
        />
      </div>
    </div>
  )
}

function toDirectoryPost(
  post: Post,
  user: ReturnType<typeof useAuthStore.getState>['user'],
  t: TFunction,
  aiSuggestion?: { reason: string; score: number } | null,
): DirectoryPost {
  const days = Math.ceil((new Date(post.expiryDate).getTime() - Date.now()) / 86400000)
  const basicReasons = computeMatchReasons(post, user)
  const matches = basicReasons
    .filter(reason => reason.tone !== 'city' && reason.tone !== 'country')
    .slice(0, 2)
    .map(reason => ({
      label: reason.labelKey ? t(reason.labelKey, { defaultValue: reason.label }) : reason.label,
      // Expertise tags are stored in English, like domain names.
      english: reason.tone === 'expertise',
    }))
  const domains = postDomains(post)
  const tags = [
    ...matches.map(match => ({ ...match, kind: 'match' as const })),
    ...domains.slice(0, 2)
      .filter(domain => !matches.some(match => match.label === domain))
      .map(label => ({ label, kind: 'domain' as const, english: true })),
  ]
  return {
    id: post.id,
    initials: initials(post.authorName),
    tags,
    title: post.title,
    description: post.confidentiality === 'meeting_only' ? t('posts.detail.ndaNotice') : post.description,
    author: post.authorName,
    location: `${post.city}, ${formatCountry(post.country)}`,
    daysLeft: days > 0 && post.status === 'active' ? t('posts.daysLeft', { count: days }) : undefined,
    stage: t(`posts.stage.${post.projectStage}`, { defaultValue: post.projectStage }),
    type: t(`posts.collab.${post.collaborationType}`, { defaultValue: post.collaborationType }),
    commitment: t(`posts.commitment.${post.levelOfCommitment ?? 'flexible'}`, { defaultValue: post.levelOfCommitment ?? 'flexible' }),
    domain: domains[0] ?? post.domain,
    domains,
    projectStage: post.projectStage,
    status: post.status,
    authorRole: post.authorRole,
    country: post.country,
    city: post.city,
    expiryDate: post.expiryDate,
    createdAt: post.createdAt,
    matchScore: user ? getCombinedMatchScore(post, user, aiSuggestion?.score) : 0,
    aiReason: aiSuggestion?.reason,
    hasAI: Boolean(aiSuggestion?.reason),
  }
}

function initials(name: string) {
  return name.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase()
}


function buildPageRange(page: number, total: number): (number | '…')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const delta = 1
  const left = page - delta
  const right = page + delta
  const pages: (number | '…')[] = []
  let prev = 0
  for (let p = 1; p <= total; p++) {
    if (p === 1 || p === total || (p >= left && p <= right)) {
      if (prev && p - prev > 1) pages.push('…')
      pages.push(p)
      prev = p
    }
  }
  return pages
}

function formatCountry(country: string) {
  const normalized = country.trim().toLowerCase()
  if (normalized === 'turkey' || normalized === 'türkiye' || normalized === 'turkiye') return 'Türkiye'
  return country
}
