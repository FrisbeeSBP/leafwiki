import { SafeSvg } from '@/components/SafeSvg'
import { NODE_KIND_SECTION, PageNode } from '@/lib/api/pages'
import { useIconPack } from '@/lib/iconPack'
import { resolvePageColor } from '@/lib/pageColors'
import { buildViewUrl } from '@/lib/routePath'
import { useTreeStore } from '@/stores/tree'
import clsx from 'clsx'
import { File, Folder, PinOff } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

type Props = {
  node: PageNode
  onUnpin: () => void
}

export function PinnedPageItem({ node, onUnpin }: Props) {
  const { t } = useTranslation('viewer')
  const activeNodeId = useTreeStore((s) => s.activeNodeId)
  const isActive = activeNodeId === node.id
  const [hovered, setHovered] = useState(false)
  const { getIconSvg } = useIconPack()
  const customIconSvg = getIconSvg(node.icon)
  const customIconColor = resolvePageColor(node.color)
  const Icon = node.kind === NODE_KIND_SECTION ? Folder : File

  return (
    <div
      className={clsx('tree-view__pinned-item', {
        'tree-view__pinned-item--active': isActive,
      })}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      data-testid="pinned-page-item"
    >
      <Link
        to={buildViewUrl(`/${node.path}`)}
        className="tree-view__pinned-item-link"
      >
        {customIconSvg ? (
          <span
            className="inline-flex size-5 shrink-0 items-center"
            style={{ color: customIconColor }}
          >
            <SafeSvg
              svg={customIconSvg}
              className="inline-flex size-5 items-center [&>svg]:size-full"
            />
          </span>
        ) : (
          <Icon size={14} className="tree-view__pinned-item-icon" />
        )}
        <span className="tree-view__pinned-item-title">{node.title}</span>
      </Link>
      {hovered && (
        <button
          className="tree-view__pinned-item-unpin"
          onClick={(e) => {
            e.preventDefault()
            onUnpin()
          }}
          title={t('pinned.unpinPage')}
          aria-label={t('pinned.unpinPageAriaLabel')}
        >
          <PinOff size={13} />
        </button>
      )}
    </div>
  )
}
