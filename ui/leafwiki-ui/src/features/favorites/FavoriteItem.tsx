import { SafeSvg } from '@/components/SafeSvg'
import { FavoriteToggleButton } from '@/features/favorites/FavoriteToggleButton'
import { NODE_KIND_SECTION, PageNode } from '@/lib/api/pages'
import { useIconPack } from '@/lib/iconPack'
import { resolvePageColor } from '@/lib/pageColors'
import { buildViewUrl } from '@/lib/routePath'
import { useTreeStore } from '@/stores/tree'
import clsx from 'clsx'
import { File, Folder } from 'lucide-react'
import { Link } from 'react-router'

type Props = {
  node: PageNode
}

export function FavoriteItem({ node }: Props) {
  const activeNodeId = useTreeStore((s) => s.activeNodeId)
  const isActive = activeNodeId === node.id
  const { getIconSvg } = useIconPack()
  const customIconSvg = getIconSvg(node.icon)
  const customIconColor = resolvePageColor(node.color)
  const Icon = node.kind === NODE_KIND_SECTION ? Folder : File

  return (
    <div
      className={clsx('tree-view__favorite-item', {
        'tree-view__favorite-item--active': isActive,
      })}
      data-testid="favorite-item"
    >
      <Link
        to={buildViewUrl(`/${node.path}`)}
        className="tree-view__favorite-item-link"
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
          <Icon size={14} className="tree-view__favorite-item-icon" />
        )}
        <span className="tree-view__favorite-item-title">{node.title}</span>
      </Link>
      <FavoriteToggleButton
        pageId={node.id}
        className="tree-view__favorite-item-remove"
      />
    </div>
  )
}
