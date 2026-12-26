import Page404 from '@/components/Page404'
import { PhosphorIconPicker } from '@/components/PhosphorIconPicker'
import { ReadingSettingsDialog } from '@/components/ReadingSettingsDialog'
import { SafeSvg } from '@/components/SafeSvg'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { PageAccessDialog } from '@/features/page/PageAccessDialog'
import { toggleMarkdownTaskCheckbox } from '@/features/preview/taskListToggle'
import { updatePage, updatePageAppearance } from '@/lib/api/pages'
import { useIconPack } from '@/lib/iconPack'
import { resolvePageColor } from '@/lib/pageColors'
import { formatRelativeTime } from '@/lib/formatDate'
import { useReadingCssVars } from '@/stores/readingSettings'
import { Globe } from '@phosphor-icons/react/dist/csr/Globe'
import { Lock } from '@phosphor-icons/react/dist/csr/Lock'
import { Users } from '@phosphor-icons/react/dist/csr/Users'
import {
  createNavigationVisitState,
  getNavigationVisitKey,
} from '@/lib/navigationVisit'
import {
  DIALOG_COPY_PAGE,
  DIALOG_DELETE_PAGE_CONFIRMATION,
  DIALOG_PAGE_PERMALINK,
} from '@/lib/registries'
import { buildHistoryUrl } from '@/lib/routePath'
import { FavoriteToggleButton } from '@/features/favorites/FavoriteToggleButton'
import { getPageAttachments, type PageAttachment } from '@/lib/api/assets'
import { hiddenPanelSectionIds } from '@/lib/panelSections'
import { pinPage } from '@/lib/api/pages'
import { createHotkeyDefinition } from '@/lib/shortcuts/shortcutCatalog'
import { useScrollRestoration } from '@/lib/useScrollRestoration'
import { captureViewerScrollAnchor } from '@/lib/viewEditScrollHandoff'
import { cn } from '@/lib/utils'
import {
  getParentWikiRoutePath,
  getWikiTargetRoutePath,
  toWikiLookupPath,
} from '@/lib/wikiPath'
import { useConfigStore } from '@/stores/config'
import { useDialogsStore } from '@/stores/dialogs'
import { useHotKeysStore } from '@/stores/hotkeys'
import { useLayoutPortalsStore } from '@/stores/layoutPortals'
import { useSessionStore } from '@/stores/session'
import { useTocPanelStore } from '@/stores/tocPanel'
import { useTreeStore } from '@/stores/tree'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router'
import { BacklinkInfo } from '../links/LinkInfo'
import { extractTocEntries } from '../preview/extractTocEntries'
import MarkdownPreview from '../preview/MarkdownPreview'
import { buildAttachmentsSection } from './attachmentsSection'
import {
  visiblePanelSections,
  withoutHiddenSections,
} from '../preview/pagePanelSection'
import { TocDropdownButton } from '../preview/TocDropdownButton'
import { TocSidePanel } from '../preview/TocSidePanel'
import { shouldShowToc } from '../preview/tocVisibility'
import { useHeadingsSection } from '../preview/useHeadingsSection'
import Breadcrumbs from './Breadcrumbs'
import EmptySectionChildrenList from './EmptySectionChildrenList'
import { PageMetadata } from './PageMetadata'
import { useHighlightsSection } from './useHighlightsSection'
import { useScrollToHeadline } from './useScrollToHeadline'
import { useScrollToSearchQuery } from './useScrollToSearchQuery'
import { useSetPageTitle } from './useSetPageTitle'
import { useToolbarActions } from './useToolbarActions'
import { useViewerStore } from './viewer'

function displayUser(label?: { username: string }) {
  return label?.username || null
}

export default function PageViewer() {
  const { t } = useTranslation('viewer')
  const location = useLocation()
  const { pathname } = location
  const navigate = useNavigate()
  const openDialog = useDialogsStore((state) => state.openDialog)
  const registerHotkey = useHotKeysStore((state) => state.registerHotkey)
  const unregisterHotkey = useHotKeysStore((state) => state.unregisterHotkey)
  const openNode = useTreeStore((state) => state.openNode)
  const setPinnedLocally = useTreeStore((s) => s.setPinnedLocally)
  const loading = useViewerStore((s) => s.isLoading)
  const error = useViewerStore((s) => s.error)
  const notFound = useViewerStore((s) => s.notFound)
  const page = useViewerStore((s) => s.page)
  const loadPageData = useViewerStore((s) => s.loadPageData)
  const setPage = useViewerStore((s) => s.setPage)
  const clearViewer = useViewerStore((s) => s.clear)
  const isPinned = useTreeStore((s) =>
    page ? (s.byId[page.id]?.pinned ?? false) : false,
  )
  const isLoggedIn = useSessionStore((s) => s.user !== null)
  const currentUser = useSessionStore((s) => s.user)
  const isAdmin = currentUser?.role === 'admin'
  const reloadTree = useTreeStore((s) => s.reloadTree)
  const treeById = useTreeStore((s) => s.byId)
  const readingStyles = useReadingCssVars()
  const { getIconSvg } = useIconPack()
  const [accessDialogOpen, setAccessDialogOpen] = useState(false)

  const treeNode = page ? treeById[page.id] : undefined
  const parentTreeNode = treeNode?.parentId
    ? treeById[treeNode.parentId]
    : undefined
  const canEditCurrentPage = isAdmin || Boolean(page?.canEdit ?? treeNode?.canEdit)
  const pageIconSvg = getIconSvg(page?.icon || treeNode?.icon)
  const pageIconColor = resolvePageColor(page?.color || treeNode?.color)

  const actions = {
    pageKind: page?.kind,
    printPage: useCallback(() => {
      window.print()
    }, []),
    editPage: useCallback(() => {
      const viewScrollAnchor = captureViewerScrollAnchor(page?.path || '')
      clearViewer()
      navigate(`/e/${page?.path || ''}`, {
        state: viewScrollAnchor ? { viewScrollAnchor } : undefined,
      })
    }, [page, navigate, clearViewer]),
    showHistory: useCallback(() => {
      navigate(buildHistoryUrl(page?.path || pathname), {
        state: createNavigationVisitState(),
      })
    }, [navigate, page, pathname]),
    showPermalink: useCallback(() => {
      if (!page) return
      openDialog(DIALOG_PAGE_PERMALINK, { page })
    }, [page, openDialog]),
    deletePage: useCallback(() => {
      openDialog(DIALOG_DELETE_PAGE_CONFIRMATION, {
        pageId: page?.id,
        redirectTo: getParentWikiRoutePath(page?.path || '/'),
      })
    }, [page, openDialog]),
    copyPage: useCallback(() => {
      if (!page) return
      openDialog(DIALOG_COPY_PAGE, { sourcePage: page })
    }, [page, openDialog]),
    isPinned,
    onPinToggle: useCallback(() => {
      if (!page) return
      const newPinned = !isPinned
      pinPage(page.id, page.version, newPinned)
        .then((updated) => {
          setPinnedLocally(page.id, newPinned, updated.version)
          toast.success(
            isPinned ? t('pinned.unpinSuccess') : t('pinned.pinSuccess'),
          )
        })
        .catch(() => toast.error(t('pinned.pinError')))
    }, [page, isPinned, setPinnedLocally, t]),
  }

  useScrollRestoration(getNavigationVisitKey(location), loading)
  useScrollToHeadline({ content: page?.content || '', isLoading: loading })
  useScrollToSearchQuery({ content: page?.content || '', isLoading: loading })
  useToolbarActions(actions)
  useSetPageTitle({ page, settled: notFound || !!error })

  useEffect(() => {
    const path = toWikiLookupPath(pathname)
    loadPageData?.(path)
  }, [pathname, loadPageData])

  useEffect(() => {
    if (!page?.id) return
    openNode(page.id)
  }, [openNode, page?.id])

  const renderError = () => {
    if (!loading && notFound) {
      return (
        <Page404 allowCreate targetPath={getWikiTargetRoutePath(pathname)} />
      )
    }
    if (!loading && error) {
      return <p className="page-viewer__error">Error: {error}</p>
    }
    return null
  }

  const tocEntries = useMemo(
    () => (page ? extractTocEntries(page.content) : []),
    [page],
  )
  const [attachments, setAttachments] = useState<PageAttachment[]>([])

  useEffect(() => {
    if (!page?.id) {
      setAttachments([])
      return
    }

    let cancelled = false
    getPageAttachments(page.id)
      .then((files) => {
        if (!cancelled) setAttachments(files)
      })
      .catch(() => {
        if (!cancelled) setAttachments([])
      })

    return () => {
      cancelled = true
    }
  }, [page?.id])

  const alwaysShowToc = useConfigStore((s) => s.pageDisplay.alwaysShowToc)
  // Set on the subheader, metadata bar and viewer alike: the first two are
  // portaled/rendered outside .page-viewer and must follow the same width
  // (index.css, [data-content-width]).
  const contentWidth = useConfigStore((s) => s.pageDisplay.contentWidth)
  const showToc = shouldShowToc(tocEntries.length, alwaysShowToc)
  const visibleTocEntries = useMemo(
    () => (showToc ? tocEntries : []),
    [showToc, tocEntries],
  )
  // One headings section (and so one scroll spy) for both the dropdown and
  // the side panel. Sections render in this order; see ADR-0021.
  const headingsSection = useHeadingsSection(visibleTocEntries)
  const highlightsSection = useHighlightsSection({
    content: page?.content,
    isLoading: loading,
  })
  const pageDisplay = useConfigStore((s) => s.pageDisplay)
  const panelSections = useMemo(
    () =>
      withoutHiddenSections(
        [
          headingsSection,
          highlightsSection,
          buildAttachmentsSection(attachments),
        ],
        hiddenPanelSectionIds(pageDisplay),
      ),
    [headingsSection, highlightsSection, attachments, pageDisplay],
  )
  const showRightPane = visiblePanelSections(panelSections).length > 0

  const toggleTocCollapsed = useTocPanelStore((state) => state.toggleCollapsed)
  const tocCollapsed = useTocPanelStore((state) => state.collapsed)

  useEffect(() => {
    if (!showRightPane) return

    const tocToggleHotkey = createHotkeyDefinition(
      'viewer.toc.toggle',
      toggleTocCollapsed,
    )
    registerHotkey(tocToggleHotkey)

    return () => unregisterHotkey(tocToggleHotkey)
  }, [showRightPane, toggleTocCollapsed, registerHotkey, unregisterHotkey])

  const handleToggleTaskCheckbox = useCallback(
    async (checkboxIndex: number, checked: boolean) => {
      const current = useViewerStore.getState().page
      if (!current || !canEditCurrentPage) return
      const nextContent = toggleMarkdownTaskCheckbox(
        current.content || '',
        checkboxIndex,
        checked,
      )
      if (nextContent === current.content) return

      setPage({ ...current, content: nextContent })
      try {
        const updated = await updatePage(
          current.id,
          current.version,
          current.title,
          current.slug,
          nextContent,
          current.tags ?? [],
          current.properties ?? {},
        )
        if (updated) {
          setPage(updated)
        }
      } catch {
        setPage(current)
        toast.error('Не удалось сохранить состояние чекбокса')
      }
    },
    [canEditCurrentPage, setPage],
  )

  const editorName = displayUser(page?.metadata?.lastAuthor)
  const updatedRelative = formatRelativeTime(page?.metadata?.updatedAt)
  const showUpdated = updatedRelative
  const subheaderRoot = useLayoutPortalsStore((state) => state.subheaderRoot)
  const tocPaneRoot = useLayoutPortalsStore((state) => state.tocPaneRoot)

  const subheader =
    page && !error && subheaderRoot
      ? createPortal(
          <div
            className={cn(
              'page-viewer__subheader print:hidden',
              showRightPane &&
                (tocCollapsed
                  ? 'page-viewer__subheader--toc-reserved-collapsed'
                  : 'page-viewer__subheader--toc-reserved'),
            )}
            data-content-width={contentWidth}
          >
            <div className="page-viewer__subheader-inner">
              <div className="page-viewer__subheader-main">
                <div className="page-viewer__subheader-copy">
                  <Breadcrumbs />
                  {showUpdated && (
                    <div className="page-viewer__metadata">
                      <span className="page-viewer__metadata-item">
                        {editorName
                          ? t('section.updatedByLabel', {
                              editor: editorName,
                              time: updatedRelative,
                            })
                          : t('section.updatedLabel', {
                              time: updatedRelative,
                            })}
                      </span>
                    </div>
                  )}
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-1.5">
                  {isLoggedIn && (
                    <FavoriteToggleButton
                      pageId={page.id}
                      size={16}
                      className="page-viewer__favorite-toggle"
                    />
                  )}
                  {canEditCurrentPage && (
                    <PhosphorIconPicker
                      value={page.icon || treeNode?.icon || ''}
                      color={page.color || treeNode?.color || ''}
                      showColorPicker
                      align="end"
                      onSelect={(iconName, nextColor) => {
                        void updatePageAppearance(page.id, {
                          icon: iconName,
                          color: nextColor ?? page.color ?? treeNode?.color ?? '',
                        })
                          .then(async () => {
                            await reloadTree()
                            loadPageData?.(toWikiLookupPath(pathname))
                            toast.success('Иконка и цвет обновлены')
                          })
                          .catch(() =>
                            toast.error('Не удалось обновить оформление'),
                          )
                      }}
                      onColorChange={(nextColor) => {
                        void updatePageAppearance(page.id, {
                          icon: page.icon || treeNode?.icon || '',
                          color: nextColor,
                        })
                          .then(async () => {
                            await reloadTree()
                            loadPageData?.(toWikiLookupPath(pathname))
                          })
                          .catch(() => {})
                      }}
                      trigger={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 shrink-0 rounded-md"
                          title="Иконка и цвет статьи"
                          aria-label="Иконка и цвет статьи"
                        >
                          {pageIconSvg ? (
                            <span
                              className="inline-flex size-6 items-center"
                              style={{ color: pageIconColor }}
                            >
                              <SafeSvg
                                svg={pageIconSvg}
                                className="inline-flex size-6 items-center [&>svg]:size-full"
                              />
                            </span>
                          ) : (
                            <span className="text-muted-foreground text-sm">
                              ✦
                            </span>
                          )}
                        </Button>
                      }
                    />
                  )}
                  {isAdmin && treeNode && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 shrink-0 gap-1.5 rounded-md px-2 text-xs"
                      onClick={() => setAccessDialogOpen(true)}
                    >
                      {(page.effectiveVisibility ??
                        treeNode.effectiveVisibility ??
                        'public') === 'public' ? (
                        <>
                          <Globe className="text-primary size-3.5" />
                          <span>Публично</span>
                        </>
                      ) : (treeNode.allowedUsers?.length || 0) +
                          (treeNode.allowedEditors?.length || 0) >
                        0 ? (
                        <>
                          <Users className="text-primary size-3.5" />
                          <span className="tabular-nums">
                            Доступ (
                            {(treeNode.allowedUsers?.length || 0) +
                              (treeNode.allowedEditors?.length || 0)}
                            )
                          </span>
                        </>
                      ) : (
                        <>
                          <Lock className="text-muted-foreground size-3.5" />
                          <span>Приватно</span>
                        </>
                      )}
                    </Button>
                  )}
                  <ReadingSettingsDialog />
                </div>
              </div>
              {showRightPane && (
                <div className="page-viewer__toc-button">
                  <TocDropdownButton sections={panelSections} />
                </div>
              )}
            </div>
          </div>,
          subheaderRoot,
        )
      : null

  const tocPane =
    showRightPane && page && !error && tocPaneRoot
      ? createPortal(<TocSidePanel sections={panelSections} />, tocPaneRoot)
      : null

  return (
    <>
      {subheader}
      {tocPane}
      {page && !error && (
        <div
          className="page-viewer__metadata-bar hidden sm:block print:hidden"
          data-content-width={contentWidth}
        >
          <div className="page-viewer__metadata-bar-inner">
            <PageMetadata page={page} />
          </div>
        </div>
      )}
      <div className="page-viewer" data-content-width={contentWidth}>
        {loading && !page && (
          <div className="page-viewer__body space-y-4 py-6">
            <Skeleton className="h-9 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-32 w-full rounded-xl" />
          </div>
        )}
        {page && !error && (
          <div className="page-viewer__body" style={readingStyles}>
            <article className="page-viewer__content reading-surface">
              <MarkdownPreview
                content={page.content}
                path={page.path}
                onToggleTaskCheckbox={
                  canEditCurrentPage ? handleToggleTaskCheckbox : undefined
                }
              />
              <EmptySectionChildrenList page={page} />
            </article>
            <BacklinkInfo />
          </div>
        )}
        {renderError()}
      </div>
      {isAdmin && treeNode && (
        <PageAccessDialog
          open={accessDialogOpen}
          onOpenChange={setAccessDialogOpen}
          node={treeNode}
          parentEffectiveVisibility={
            parentTreeNode?.effectiveVisibility ?? 'public'
          }
          onSaved={() => loadPageData?.(toWikiLookupPath(pathname))}
        />
      )}
    </>
  )
}
