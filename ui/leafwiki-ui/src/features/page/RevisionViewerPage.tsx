import Page404 from '@/components/Page404'
import { Button } from '@/components/ui/button'
import { useProgressbarStore } from '@/features/progressbar/progressbarStore'
import MarkdownPreview from '@/features/preview/MarkdownPreview'
import { ApiError } from '@/lib/api/auth'
import { isPageNotFoundError } from '@/lib/api/errors'
import { getPermalinkTarget } from '@/lib/api/pages'
import {
  buildRevisionAssetUrl,
  buildRevisionPermalinkPath,
  extractRevisionSemver,
  getLatestRevision,
  getRevisionSnapshot,
  type Revision,
  type RevisionSnapshot,
} from '@/lib/api/revisions'
import { withBasePath } from '@/lib/routePath'
import { useDateTimeFormat } from '@/lib/useDateTimeFormat'
import { useReadingCssVars } from '@/stores/readingSettings'
import { AlertTriangle, ArrowRight, Check, Copy, History } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'

export type RevisionViewerPageProps = {
  pageId: string
  revisionId: string
}

export default function RevisionViewerPage({
  pageId,
  revisionId,
}: RevisionViewerPageProps) {
  const { t } = useTranslation('history')
  const { formatDateTime } = useDateTimeFormat()
  const location = useLocation()
  const navigate = useNavigate()
  const setLoading = useProgressbarStore((s) => s.setLoading)
  const readingStyles = useReadingCssVars()

  const [snapshot, setSnapshot] = useState<RevisionSnapshot | null>(null)
  const [latestRevision, setLatestRevision] = useState<Revision | null>(null)
  const [latestPath, setLatestPath] = useState<string>('/')
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let active = true

    const load = async () => {
      setLoading(true)
      setNotFound(false)
      setError(null)
      setSnapshot(null)

      const [targetRes, snapshotRes, latestRes] = await Promise.allSettled([
        getPermalinkTarget(pageId),
        getRevisionSnapshot(pageId, revisionId),
        getLatestRevision(pageId),
      ])

      if (!active) return

      const resolvedPath =
        targetRes.status === 'fulfilled'
          ? targetRes.value.path
            ? `/${targetRes.value.path}`
            : '/'
          : null

      if (snapshotRes.status === 'rejected') {
        const err = snapshotRes.reason
        const isNotFound =
          isPageNotFoundError(err) ||
          (err instanceof ApiError && err.status === 404)

        // If the requested revision does not exist (or the second URL segment is
        // a legacy permalink slug), fall back cleanly to the latest document version.
        if (isNotFound && resolvedPath !== null) {
          setLoading(false)
          navigate(resolvedPath, { replace: true, state: location.state })
          return
        }

        if (
          targetRes.status === 'rejected' &&
          isPageNotFoundError(targetRes.reason)
        ) {
          setNotFound(true)
          setLoading(false)
          return
        }

        if (isNotFound) {
          setNotFound(true)
          setLoading(false)
          return
        }

        setError(err instanceof Error ? err.message : t('errors.loadPreviewFallback'))
        setLoading(false)
        return
      }

      setSnapshot(snapshotRes.value)
      if (resolvedPath !== null) {
        setLatestPath(resolvedPath)
      } else if (snapshotRes.value.revision.path) {
        setLatestPath(`/${snapshotRes.value.revision.path}`)
      }
      if (latestRes.status === 'fulfilled') {
        setLatestRevision(latestRes.value)
      } else {
        setLatestRevision(null)
      }
      setLoading(false)
    }

    void load()

    return () => {
      active = false
      setLoading(false)
    }
  }, [pageId, revisionId, location.state, navigate, setLoading, t])

  const resolveAssetUrl = useCallback(
    (src: string) => {
      const normalizedSrc = src.startsWith('assets/') ? `/${src}` : src
      const assetPrefix = `/assets/${pageId}/`
      if (!normalizedSrc.startsWith(assetPrefix)) {
        return src
      }
      return buildRevisionAssetUrl(
        pageId,
        revisionId,
        normalizedSrc.slice(assetPrefix.length),
      )
    },
    [pageId, revisionId],
  )

  const handleCopyLink = async () => {
    if (typeof window === 'undefined') return
    const url = `${window.location.origin}${withBasePath(buildRevisionPermalinkPath(pageId, revisionId))}`
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      toast.success(t('toasts.copyLinkSuccess'))
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error(t('toasts.copyLinkError'))
    }
  }

  if (notFound) {
    return <Page404 />
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        <p className="page-viewer__error">{error}</p>
      </div>
    )
  }

  if (!snapshot) {
    return null
  }

  const rev = snapshot.revision
  const semver = extractRevisionSemver(rev)
  const formattedDate = rev.createdAt
    ? formatDateTime(rev.createdAt) || rev.createdAt
    : t('common.unknownTime')
  const author = rev.author?.username || rev.authorId || t('common.unknown')
  const isOutdated =
    latestRevision !== null && latestRevision.id !== rev.id

  return (
    <div
      className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-8"
      style={readingStyles}
      data-testid="standalone-revision-viewer"
    >
      {isOutdated ? (
        <div
          role="alert"
          data-testid="outdated-revision-banner"
          className="mb-6 flex flex-col gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-amber-950 dark:text-amber-100 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="space-y-0.5 text-sm">
              <div className="font-semibold">
                {t('standalone.outdatedTitle', { date: formattedDate })}
              </div>
              <div className="text-xs opacity-85">
                {semver
                  ? t('standalone.outdatedDescriptionWithVersion', {
                      version: semver,
                      date: formattedDate,
                    })
                  : t('standalone.outdatedDescription', {
                      date: formattedDate,
                    })}
              </div>
            </div>
          </div>
          <Button asChild variant="outline" size="sm" className="shrink-0">
            <Link to={latestPath}>
              {t('standalone.openLatest')}
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      ) : null}

      <header className="mb-6 flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {rev.title}
            </h1>
            {semver ? (
              <span
                data-testid="standalone-revision-semver"
                className="inline-flex items-center rounded-md border bg-muted px-2 py-0.5 font-mono text-xs font-semibold"
              >
                {semver}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <History className="h-3.5 w-3.5" />
              {t('header.revisionBy', { author, time: formattedDate })}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleCopyLink()}
          >
            {copied ? (
              <Check className="mr-1.5 h-3.5 w-3.5" />
            ) : (
              <Copy className="mr-1.5 h-3.5 w-3.5" />
            )}
            {t('header.copyLink')}
          </Button>
          {!isOutdated ? (
            <Button asChild variant="outline" size="sm">
              <Link to={latestPath}>
                {t('standalone.openPage')}
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          ) : null}
        </div>
      </header>

      <article className="reading-surface">
        <MarkdownPreview
          content={snapshot.content}
          path={rev.path}
          resolveAssetUrl={resolveAssetUrl}
        />
      </article>
    </div>
  )
}
