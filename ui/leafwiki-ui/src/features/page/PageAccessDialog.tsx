import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  resolveOAuthUsersByIds,
  searchOAuthUsers,
  updatePageAccess,
  type FrisbeeOAuthUser,
  type PageNode,
  type PageVisibility,
} from '@/lib/api/pages'
import { useTreeStore } from '@/stores/tree'
import { Globe } from '@phosphor-icons/react/dist/csr/Globe'
import { Lock } from '@phosphor-icons/react/dist/csr/Lock'
import { MagnifyingGlass } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { Trash } from '@phosphor-icons/react/dist/csr/Trash'
import { Users } from '@phosphor-icons/react/dist/csr/Users'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  node: PageNode
  parentEffectiveVisibility?: 'public' | 'private'
  onSaved?: () => void
}

type MemberRole = 'read' | 'edit'

export function PageAccessDialog({
  open,
  onOpenChange,
  node,
  parentEffectiveVisibility = 'private',
  onSaved,
}: Props) {
  const reloadTree = useTreeStore((s) => s.reloadTree)

  const [visibility, setVisibility] = useState<PageVisibility>(
    node.visibility || 'inherit',
  )
  const [allowedUsers, setAllowedUsers] = useState<string[]>(
    node.allowedUsers || [],
  )
  const [allowedEditors, setAllowedEditors] = useState<string[]>(
    node.allowedEditors || [],
  )
  const [search, setSearch] = useState('')
  const [searchResults, setSearchResults] = useState<FrisbeeOAuthUser[]>([])
  const [resolvedProfiles, setResolvedProfiles] = useState<
    Record<string, FrisbeeOAuthUser>
  >({})
  const [saving, setSaving] = useState(false)
  const [confirmPublicOpen, setConfirmPublicOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    setVisibility(node.visibility || 'inherit')
    setAllowedUsers(node.allowedUsers || [])
    setAllowedEditors(node.allowedEditors || [])
    const allIds = Array.from(
      new Set([...(node.allowedUsers || []), ...(node.allowedEditors || [])]),
    )
    if (allIds.length > 0) {
      void resolveOAuthUsersByIds(allIds)
        .then((list) => {
          const map: Record<string, FrisbeeOAuthUser> = {}
          for (const u of list) map[u.id] = u
          setResolvedProfiles((prev) => ({ ...prev, ...map }))
        })
        .catch(() => {})
    }
  }, [open, node])

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => {
      void searchOAuthUsers(search)
        .then(setSearchResults)
        .catch(() => setSearchResults([]))
    }, 250)
    return () => window.clearTimeout(timer)
  }, [open, search])

  const members = useMemo(() => {
    const map = new Map<string, MemberRole>()
    for (const id of allowedUsers) map.set(id, 'read')
    for (const id of allowedEditors) map.set(id, 'edit')
    return Array.from(map.entries()).map(([id, role]) => ({
      id,
      role,
      profile: resolvedProfiles[id],
    }))
  }, [allowedUsers, allowedEditors, resolvedProfiles])

  const setMemberRole = (
    userId: string,
    role: MemberRole,
    profile?: FrisbeeOAuthUser,
  ) => {
    if (profile) {
      setResolvedProfiles((prev) => ({ ...prev, [userId]: profile }))
    }
    if (role === 'edit') {
      setAllowedEditors((prev) =>
        prev.includes(userId) ? prev : [...prev, userId],
      )
      setAllowedUsers((prev) => prev.filter((id) => id !== userId))
    } else {
      setAllowedUsers((prev) =>
        prev.includes(userId) ? prev : [...prev, userId],
      )
      setAllowedEditors((prev) => prev.filter((id) => id !== userId))
    }
  }

  const removeMember = (userId: string) => {
    setAllowedUsers((prev) => prev.filter((id) => id !== userId))
    setAllowedEditors((prev) => prev.filter((id) => id !== userId))
  }

  const handleVisibilityChange = (next: PageVisibility) => {
    if (
      next === 'public' &&
      parentEffectiveVisibility === 'private' &&
      node.effectiveVisibility !== 'public'
    ) {
      setConfirmPublicOpen(true)
      return
    }
    setVisibility(next)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await updatePageAccess(node.id, {
        visibility,
        allowedUsers,
        allowedEditors,
      })
      await reloadTree()
      toast.success('Настройки доступа сохранены')
      onSaved?.()
      onOpenChange(false)
    } catch {
      toast.error('Не удалось сохранить настройки доступа')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {visibility === 'public' ? (
                <Globe className="text-primary size-5" />
              ) : (
                <Lock className="text-muted-foreground size-5" />
              )}
              Доступ: {node.title}
            </DialogTitle>
            <DialogDescription>
              Управляйте публичностью и выдачей прав на чтение и редактирование
              для{' '}
              {node.kind === 'section'
                ? 'этой папки и всех вложенных статей'
                : 'этой статьи'}
              .
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-2">
            {/* Visibility selector */}
            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground">
                Режим видимости
              </label>
              <Select
                value={visibility}
                onValueChange={(v) =>
                  handleVisibilityChange(v as PageVisibility)
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="inherit">
                    По умолчанию (наследовать:{' '}
                    {parentEffectiveVisibility === 'public'
                      ? 'Публично'
                      : 'Приватно'}
                    )
                  </SelectItem>
                  <SelectItem value="private">
                    Приватно (только админы и выбранные пользователи)
                  </SelectItem>
                  <SelectItem value="public">
                    Публично (чтение для всех без авторизации)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Per-user ACL */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
                  <Users className="size-3.5" />
                  Персональный доступ (чтение / редактирование)
                </label>
                <span className="text-muted-foreground text-xs tabular-nums">
                  {members.length}
                </span>
              </div>

              <div className="relative">
                <MagnifyingGlass className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Поиск пользователя Frisbee по имени, email или ID..."
                  className="h-9 pl-8 text-xs"
                />
              </div>

              {search.trim().length > 0 && searchResults.length > 0 && (
                <div className="border-border/70 bg-popover max-h-40 space-y-1 overflow-y-auto rounded-lg border p-1.5">
                  {searchResults.map((u) => {
                    const alreadyAdded =
                      allowedUsers.includes(u.id) ||
                      allowedEditors.includes(u.id)
                    return (
                      <div
                        key={u.id}
                        className="hover:bg-accent/50 flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium">
                            {u.name || u.username || u.email || u.id}
                          </div>
                          {u.email && (
                            <div className="text-muted-foreground truncate text-[11px]">
                              {u.email}
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[11px]"
                            disabled={alreadyAdded}
                            onClick={() => {
                              setMemberRole(u.id, 'read', u)
                              setSearch('')
                            }}
                          >
                            Чтение
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="h-7 px-2 text-[11px]"
                            disabled={alreadyAdded}
                            onClick={() => {
                              setMemberRole(u.id, 'edit', u)
                              setSearch('')
                            }}
                          >
                            Редактирование
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {members.length === 0 ? (
                <div className="border-border/60 text-muted-foreground rounded-lg border border-dashed p-4 text-center text-xs">
                  Дополнительные пользователи не добавлены — доступ только у
                  админов
                  {visibility === 'public' ? ' (чтение открыто всем)' : ''}.
                </div>
              ) : (
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {members.map(({ id, role, profile }) => (
                    <div
                      key={id}
                      className="border-border/60 bg-card flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          {profile?.name ||
                            profile?.username ||
                            profile?.email ||
                            id}
                        </div>
                        {profile?.email && (
                          <div className="text-muted-foreground truncate text-[11px]">
                            {profile.email}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Select
                          value={role}
                          onValueChange={(v) =>
                            setMemberRole(id, v as MemberRole)
                          }
                        >
                          <SelectTrigger className="h-7 w-36 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="read">Чтение</SelectItem>
                            <SelectItem value="edit">Редактирование</SelectItem>
                          </SelectContent>
                        </Select>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="text-muted-foreground hover:text-destructive size-7"
                          aria-label="Удалить доступ"
                          onClick={() => removeMember(id)}
                        >
                          <Trash className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Отмена
            </Button>
            <Button type="button" disabled={saving} onClick={handleSave}>
              {saving ? 'Сохранение...' : 'Сохранить'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Warning when making a child public inside a private folder */}
      <AlertDialog
        open={confirmPublicOpen}
        onOpenChange={setConfirmPublicOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Открыть публичный доступ внутри приватной папки?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Родительский раздел является приватным. Если сделать «{node.title}»
              публичной, эта{' '}
              {node.kind === 'section' ? 'папка' : 'статья'} станет доступна для
              чтения всем пользователям интернета без входа в аккаунт.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setVisibility('public')
                setConfirmPublicOpen(false)
              }}
            >
              Да, сделать публичной
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
