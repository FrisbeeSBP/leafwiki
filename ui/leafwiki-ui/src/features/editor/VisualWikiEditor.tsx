import { PhosphorIconPicker } from '@/components/PhosphorIconPicker'
import { ReadingSettingsDialog } from '@/components/ReadingSettingsDialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { uploadAsset } from '@/lib/api/assets'
import { NODE_KIND_SECTION, type PageNode } from '@/lib/api/pages'
import { useIconPack } from '@/lib/iconPack'
import { DIALOG_ASSET_MANAGER } from '@/lib/registries'
import { cn } from '@/lib/utils'
import {
  applyViewerScrollAnchor,
  type ViewScrollAnchor,
} from '@/lib/viewEditScrollHandoff'
import { useDialogsStore } from '@/stores/dialogs'
import { useReadingCssVars } from '@/stores/readingSettings'
import { useTreeStore } from '@/stores/tree'
import {
  Columns3,
  FileText,
  Folder,
  Merge,
  Plus,
  Rows3,
  Search,
  Split,
  Trash2,
} from 'lucide-react'
import { ArrowClockwise } from '@phosphor-icons/react/dist/csr/ArrowClockwise'
import { ArrowCounterClockwise } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { CaretDown } from '@phosphor-icons/react/dist/csr/CaretDown'
import { CheckSquare } from '@phosphor-icons/react/dist/csr/CheckSquare'
import { Code } from '@phosphor-icons/react/dist/csr/Code'
import { CodeBlock } from '@phosphor-icons/react/dist/csr/CodeBlock'
import { Eraser } from '@phosphor-icons/react/dist/csr/Eraser'
import { Image as ImageIcon } from '@phosphor-icons/react/dist/csr/Image'
import { Link as LinkIcon } from '@phosphor-icons/react/dist/csr/Link'
import { ListBullets } from '@phosphor-icons/react/dist/csr/ListBullets'
import { ListNumbers } from '@phosphor-icons/react/dist/csr/ListNumbers'
import { Paperclip } from '@phosphor-icons/react/dist/csr/Paperclip'
import { Quotes } from '@phosphor-icons/react/dist/csr/Quotes'
import { Smiley } from '@phosphor-icons/react/dist/csr/Smiley'
import { Table as TableIcon } from '@phosphor-icons/react/dist/csr/Table'
import { TextB } from '@phosphor-icons/react/dist/csr/TextB'
import { TextItalic } from '@phosphor-icons/react/dist/csr/TextItalic'
import { TextStrikethrough } from '@phosphor-icons/react/dist/csr/TextStrikethrough'
import CodeExtension from '@tiptap/extension-code'
import ImageExtension from '@tiptap/extension-image'
import LinkExtension from '@tiptap/extension-link'
import Placeholder from '@tiptap/extension-placeholder'
import { Table } from '@tiptap/extension-table'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'
import TableRow from '@tiptap/extension-table-row'
import TaskItem from '@tiptap/extension-task-item'
import TaskList from '@tiptap/extension-task-list'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import { toast } from 'sonner'
import { htmlToMarkdown } from './htmlToMarkdown'
import { markdownToEditorHtml } from './markdownBridge'
import type { MarkdownEditorRef } from './MarkdownEditor'
import { PhosphorIconNode } from './phosphorIconExtension'

type WikiLinkOption = {
  id: string
  title: string
  path: string
  kind: 'page' | 'section'
  depth: number
}

function flattenWikiPages(node: PageNode, depth = 0): WikiLinkOption[] {
  const out: WikiLinkOption[] = []
  if (node.id !== 'root') {
    out.push({
      id: node.id,
      title: node.title || node.slug,
      path: node.path,
      kind: node.kind,
      depth,
    })
  }
  for (const child of node.children ?? []) {
    out.push(...flattenWikiPages(child, node.id === 'root' ? 0 : depth + 1))
  }
  return out
}

type Props = {
  initialValue?: string
  onChange: (newValue: string) => void
  pageId: string
  placeholder?: string
  initialScrollAnchor?: ViewScrollAnchor | null
}

const VisualWikiEditor = forwardRef<MarkdownEditorRef, Props>(
  function VisualWikiEditor(
    {
      initialValue = '',
      onChange,
      pageId,
      placeholder = 'Начните писать текст статьи...',
      initialScrollAnchor = null,
    },
    ref,
  ) {
    const { iconPack } = useIconPack()
    const readingStyles = useReadingCssVars()
    const openDialog = useDialogsStore((s) => s.openDialog)

    const [linkDialogOpen, setLinkDialogOpen] = useState(false)
    const [linkUrl, setLinkUrl] = useState('')
    const [linkTitle, setLinkTitle] = useState('')
    const [linkPageQuery, setLinkPageQuery] = useState('')
    const [tablePopoverOpen, setTablePopoverOpen] = useState(false)
    const [tableHoverSize, setTableHoverSize] = useState<{
      rows: number
      cols: number
    }>({ rows: 3, cols: 3 })
    const tree = useTreeStore((s) => s.tree)
    const [, setSelectionTick] = useState(0)
    const lastEmittedMarkdownRef = useRef<string>(initialValue)
    const fileInputRef = useRef<HTMLInputElement | null>(null)
    const canvasScrollRef = useRef<HTMLDivElement | null>(null)
    const appliedScrollAnchorRef = useRef(false)
    const dummyViewRef = useRef(null)

    const wikiPages = useMemo(
      () => (tree ? flattenWikiPages(tree) : []),
      [tree],
    )
    const filteredWikiPages = useMemo(() => {
      const q = linkPageQuery.trim().toLowerCase()
      if (!q) return wikiPages.slice(0, 40)
      return wikiPages
        .filter(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            p.path.toLowerCase().includes(q),
        )
        .slice(0, 40)
    }, [wikiPages, linkPageQuery])

    const editor = useEditor({
      extensions: [
        StarterKit.configure({
          heading: { levels: [1, 2, 3, 4] },
          code: false,
          link: false,
        }),
        CodeExtension,
        LinkExtension.configure({
          openOnClick: false,
          HTMLAttributes: { class: 'text-primary underline cursor-pointer' },
        }),
        Placeholder.configure({
          placeholder,
          emptyEditorClass: 'is-editor-empty',
          emptyNodeClass: 'is-empty',
          showOnlyCurrent: false,
        }),
        ImageExtension.configure({
          inline: false,
          allowBase64: false,
        }),
        Table.configure({ resizable: true }),
        TableRow,
        TableHeader,
        TableCell,
        TaskList,
        TaskItem.configure({ nested: true }),
        PhosphorIconNode,
      ],
      content: markdownToEditorHtml(initialValue),
      editorProps: {
        attributes: {
          class: 'prose-entry focus:outline-none min-h-[360px]',
        },
      },
      onUpdate: ({ editor: ed }) => {
        const md = htmlToMarkdown(ed.getHTML())
        lastEmittedMarkdownRef.current = md
        onChange(md)
        setSelectionTick((n) => n + 1)
      },
      onSelectionUpdate: () => setSelectionTick((n) => n + 1),
      onTransaction: () => setSelectionTick((n) => n + 1),
    })

    // Re-sync when switching pages or loading initial content
    useEffect(() => {
      if (!editor) return
      if (initialValue === lastEmittedMarkdownRef.current) return
      lastEmittedMarkdownRef.current = initialValue
      editor.commands.setContent(markdownToEditorHtml(initialValue), {
        emitUpdate: false,
      })
    }, [editor, initialValue, pageId])

    // Apply view->edit scroll handoff once after TipTap mounts its content
    useEffect(() => {
      if (!editor || !initialScrollAnchor || appliedScrollAnchorRef.current) return
      const scrollEl = canvasScrollRef.current
      if (!scrollEl) return
      appliedScrollAnchorRef.current = true
      let frameOne = 0
      let frameTwo = 0
      frameOne = requestAnimationFrame(() => {
        frameTwo = requestAnimationFrame(() => {
          if (canvasScrollRef.current) {
            applyViewerScrollAnchor(canvasScrollRef.current, initialScrollAnchor)
          }
        })
      })
      return () => {
        cancelAnimationFrame(frameOne)
        cancelAnimationFrame(frameTwo)
      }
    }, [editor, initialScrollAnchor])

    // Refresh custom phosphor icon node views once the icon pack finishes loading
    useEffect(() => {
      if (!editor || iconPack.length === 0) return
      const html = editor.getHTML()
      if (html.includes('data-phosphor-icon')) {
        editor.commands.setContent(html, { emitUpdate: false })
      }
    }, [editor, iconPack.length])

    const handleUploadImageFile = useCallback(
      async (file: File) => {
        if (!editor || !pageId) return
        try {
          const uploaded = await uploadAsset(pageId, file)
          if (uploaded?.file) {
            const src = uploaded.file.startsWith('/')
              ? uploaded.file
              : `/assets/${uploaded.file}`
            editor.chain().focus().setImage({ src, alt: file.name }).run()
            toast.success('Изображение загружено')
          }
        } catch {
          toast.error('Не удалось загрузить файл')
        }
      },
      [editor, pageId],
    )

    const handlePasteOrDropFiles = useCallback(
      (files: FileList | null | undefined) => {
        if (!files || files.length === 0) return false
        const imageFiles = Array.from(files).filter((f) =>
          f.type.startsWith('image/'),
        )
        if (imageFiles.length === 0) return false
        for (const f of imageFiles) {
          void handleUploadImageFile(f)
        }
        return true
      },
      [handleUploadImageFile],
    )

    useImperativeHandle(
      ref,
      () => ({
        insertAtCursor: (text: string) => {
          if (!editor) return
          const imgMatch = text.match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
          if (imgMatch) {
            editor
              .chain()
              .focus()
              .setImage({ src: imgMatch[2], alt: imgMatch[1] })
              .run()
            return
          }
          const linkMatch = text.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
          if (linkMatch) {
            editor
              .chain()
              .focus()
              .insertContent(
                `<a href="${linkMatch[2]}">${linkMatch[1]}</a>`,
              )
              .run()
            return
          }
          editor.chain().focus().insertContent(text).run()
        },
        getMarkdown: () =>
          editor ? htmlToMarkdown(editor.getHTML()) : initialValue,
        insertWrappedText: (before: string) => {
          if (!editor) return
          if (before === '**') editor.chain().focus().toggleBold().run()
          else if (before === '_' || before === '*')
            editor.chain().focus().toggleItalic().run()
          else if (before === '`') editor.chain().focus().toggleCode().run()
          else if (before === '~~') editor.chain().focus().toggleStrike().run()
        },
        insertHeading: (level: 1 | 2 | 3) => {
          editor?.chain().focus().toggleHeading({ level }).run()
        },
        replaceSelection: (text: string) => {
          editor?.chain().focus().insertContent(text).run()
        },
        replaceFilenameInMarkdown: (before: string, after: string) => {
          if (!editor) return
          const current = htmlToMarkdown(editor.getHTML())
          const updated = current.split(before).join(after)
          lastEmittedMarkdownRef.current = updated
          editor.commands.setContent(markdownToEditorHtml(updated), {
            emitUpdate: false,
          })
          onChange(updated)
        },
        editorViewRef: dummyViewRef,
        focus: () => editor?.commands.focus(),
        undo: () => editor?.chain().focus().undo().run(),
        redo: () => editor?.chain().focus().redo().run(),
        canUndo: () => editor?.can().undo() ?? false,
        canRedo: () => editor?.can().redo() ?? false,
        pasteRich: async () => {},
        pastePlain: async () => {},
      }),
      [editor, initialValue, onChange],
    )

    const activeHeadingLevel = [1, 2, 3, 4].find((lvl) =>
      editor?.isActive('heading', { level: lvl }),
    )
    const activeHeadingLabel = activeHeadingLevel
      ? `H${activeHeadingLevel}`
      : 'Normal'

    const openLinkModal = () => {
      if (!editor) return
      const currentUrl = (editor.getAttributes('link').href as string) || ''
      setLinkUrl(currentUrl)
      setLinkTitle('')
      setLinkPageQuery('')
      setLinkDialogOpen(true)
    }

    const applyLink = (overrideUrl?: string, overrideTitle?: string) => {
      if (!editor) return
      const trimmed = (overrideUrl ?? linkUrl).trim()
      if (!trimmed) {
        editor.chain().focus().extendMarkRange('link').unsetLink().run()
      } else {
        const href = /^(https?:\/\/|mailto:|\/|#)/i.test(trimmed)
          ? trimmed
          : `https://${trimmed}`
        const { empty } = editor.state.selection
        if (empty && !editor.isActive('link')) {
          const text = (overrideTitle ?? linkTitle).trim() || href
          editor
            .chain()
            .focus()
            .insertContent({
              type: 'text',
              text,
              marks: [{ type: 'link', attrs: { href } }],
            })
            .run()
        } else {
          editor.chain().focus().extendMarkRange('link').setLink({ href }).run()
        }
      }
      setLinkDialogOpen(false)
    }

    const clearFormatting = () => {
      editor?.chain().focus().clearNodes().unsetAllMarks().run()
    }

    return (
      <div
        className="bg-background flex min-h-0 flex-1 flex-col overflow-hidden"
        onPaste={(e) => {
          if (handlePasteOrDropFiles(e.clipboardData?.files)) {
            e.preventDefault()
          }
        }}
        onDrop={(e) => {
          if (handlePasteOrDropFiles(e.dataTransfer?.files)) {
            e.preventDefault()
          }
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void handleUploadImageFile(file)
            e.target.value = ''
          }}
        />

        {/* Formatting Toolbar */}
        {editor && (
          <div className="border-border/50 bg-background/80 flex shrink-0 flex-wrap items-center gap-1 border-b px-3 py-1.5 backdrop-blur-sm md:px-6">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8 shrink-0 rounded-md"
              title="Отменить"
              aria-label="Отменить"
              disabled={!editor.can().undo()}
              onClick={() => editor.chain().focus().undo().run()}
            >
              <ArrowCounterClockwise className="size-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8 shrink-0 rounded-md"
              title="Повторить"
              aria-label="Повторить"
              disabled={!editor.can().redo()}
              onClick={() => editor.chain().focus().redo().run()}
            >
              <ArrowClockwise className="size-4" />
            </Button>

            <div className="bg-border mx-1 h-5 w-px shrink-0" />

            <Button
              type="button"
              size="icon"
              variant={editor.isActive('bold') ? 'secondary' : 'ghost'}
              className="size-8 shrink-0 rounded-md"
              title="Жирный"
              aria-label="Жирный"
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              <TextB weight="bold" className="size-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant={editor.isActive('italic') ? 'secondary' : 'ghost'}
              className="size-8 shrink-0 rounded-md"
              title="Курсив"
              aria-label="Курсив"
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              <TextItalic weight="bold" className="size-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant={editor.isActive('strike') ? 'secondary' : 'ghost'}
              className="size-8 shrink-0 rounded-md"
              title="Зачёркнутый"
              aria-label="Зачёркнутый"
              onClick={() => editor.chain().focus().toggleStrike().run()}
            >
              <TextStrikethrough weight="bold" className="size-4" />
            </Button>

            <Button
              type="button"
              size="icon"
              variant={editor.isActive('link') ? 'secondary' : 'ghost'}
              className="size-8 shrink-0 rounded-md"
              title="Ссылка"
              aria-label="Ссылка"
              onClick={openLinkModal}
            >
              <LinkIcon weight="bold" className="size-4" />
            </Button>

            <div className="bg-border mx-1 h-5 w-px shrink-0" />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 shrink-0 gap-1 rounded-md px-2"
                >
                  <span className="text-xs font-semibold">
                    {activeHeadingLabel}
                  </span>
                  <CaretDown weight="bold" className="size-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-36">
                <DropdownMenuItem
                  className={
                    activeHeadingLabel === 'Normal' ? 'bg-secondary' : ''
                  }
                  onClick={() => editor.chain().focus().setParagraph().run()}
                >
                  Обычный текст
                </DropdownMenuItem>
                {([1, 2, 3, 4] as const).map((level) => (
                  <DropdownMenuItem
                    key={level}
                    className={
                      activeHeadingLabel === `H${level}` ? 'bg-secondary' : ''
                    }
                    onClick={() =>
                      editor.chain().focus().toggleHeading({ level }).run()
                    }
                  >
                    Заголовок H{level}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8 shrink-0 rounded-md"
              title="Очистить форматирование"
              aria-label="Очистить форматирование"
              onClick={clearFormatting}
            >
              <Eraser weight="bold" className="size-4" />
            </Button>

            <div className="bg-border mx-1 h-5 w-px shrink-0" />

            <Button
              type="button"
              size="icon"
              variant={editor.isActive('bulletList') ? 'secondary' : 'ghost'}
              className="size-8 shrink-0 rounded-md"
              title="Маркированный список"
              aria-label="Маркированный список"
              onClick={() => editor.chain().focus().toggleBulletList().run()}
            >
              <ListBullets weight="bold" className="size-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant={editor.isActive('orderedList') ? 'secondary' : 'ghost'}
              className="size-8 shrink-0 rounded-md"
              title="Нумерованный список"
              aria-label="Нумерованный список"
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
            >
              <ListNumbers weight="bold" className="size-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant={editor.isActive('taskList') ? 'secondary' : 'ghost'}
              className="size-8 shrink-0 rounded-md"
              title="Чек-лист"
              aria-label="Чек-лист"
              onClick={() => editor.chain().focus().toggleTaskList().run()}
            >
              <CheckSquare weight="bold" className="size-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant={editor.isActive('blockquote') ? 'secondary' : 'ghost'}
              className="size-8 shrink-0 rounded-md"
              title="Цитата"
              aria-label="Цитата"
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
            >
              <Quotes weight="bold" className="size-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant={editor.isActive('code') ? 'secondary' : 'ghost'}
              className="size-8 shrink-0 rounded-md"
              title="Код"
              aria-label="Код"
              onClick={() => editor.chain().focus().toggleCode().run()}
            >
              <Code weight="bold" className="size-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant={editor.isActive('codeBlock') ? 'secondary' : 'ghost'}
              className="size-8 shrink-0 rounded-md"
              title="Блок кода"
              aria-label="Блок кода"
              onClick={() => editor.chain().focus().toggleCodeBlock().run()}
            >
              <CodeBlock weight="bold" className="size-4" />
            </Button>
            <Popover open={tablePopoverOpen} onOpenChange={setTablePopoverOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant={editor.isActive('table') ? 'secondary' : 'ghost'}
                  className="size-8 shrink-0 rounded-md"
                  title="Вставить таблицу"
                  aria-label="Вставить таблицу"
                >
                  <TableIcon weight="bold" className="size-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-56 space-y-2.5 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">Вставить таблицу</span>
                  <span className="text-muted-foreground tabular-nums">
                    {tableHoverSize.rows} × {tableHoverSize.cols}
                  </span>
                </div>
                <div
                  className="grid grid-cols-6 gap-1"
                  onMouseLeave={() => setTableHoverSize({ rows: 3, cols: 3 })}
                >
                  {Array.from({ length: 36 }).map((_, idx) => {
                    const r = Math.floor(idx / 6) + 1
                    const c = (idx % 6) + 1
                    const active =
                      r <= tableHoverSize.rows && c <= tableHoverSize.cols
                    return (
                      <button
                        key={`${r}-${c}`}
                        type="button"
                        aria-label={`Таблица ${r} на ${c}`}
                        className={cn(
                          'h-6 w-full rounded-[4px] border transition-colors',
                          active
                            ? 'border-primary bg-primary/20'
                            : 'border-border/70 bg-muted/30 hover:border-primary/50',
                        )}
                        onMouseEnter={() =>
                          setTableHoverSize({ rows: r, cols: c })
                        }
                        onClick={() => {
                          editor
                            .chain()
                            .focus()
                            .insertTable({
                              rows: r,
                              cols: c,
                              withHeaderRow: true,
                            })
                            .run()
                          setTablePopoverOpen(false)
                        }}
                      />
                    )
                  })}
                </div>
              </PopoverContent>
            </Popover>

            <div className="bg-border mx-1 h-5 w-px shrink-0" />

            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8 shrink-0 rounded-md"
              title="Загрузить изображение"
              aria-label="Загрузить изображение"
              onClick={() => fileInputRef.current?.click()}
            >
              <ImageIcon weight="bold" className="size-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8 shrink-0 rounded-md"
              title="Вложения страницы"
              aria-label="Вложения страницы"
              onClick={() =>
                openDialog(DIALOG_ASSET_MANAGER, {
                  pageId,
                  onInsert: (md: string) => {
                    const imgMatch = md.match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
                    if (imgMatch) {
                      editor
                        .chain()
                        .focus()
                        .setImage({ src: imgMatch[2], alt: imgMatch[1] })
                        .run()
                    } else {
                      editor.chain().focus().insertContent(md).run()
                    }
                  },
                })
              }
            >
              <Paperclip weight="bold" className="size-4" />
            </Button>

            {/* Custom Phosphor Emoji Picker */}
            <PhosphorIconPicker
              clearable={false}
              onSelect={(iconName) => {
                if (iconName) {
                  editor.chain().focus().insertPhosphorIcon(iconName).run()
                }
              }}
              trigger={
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-8 shrink-0 rounded-md"
                  title="Вставить кастомную иконку / эмодзи"
                  aria-label="Вставить кастомную иконку"
                >
                  <Smiley weight="bold" className="size-4" />
                </Button>
              }
            />

            <div className="bg-border mx-1 ml-auto h-5 w-px shrink-0" />

            <ReadingSettingsDialog />
          </div>
        )}

        {/* Contextual shadcn/ui Table Controls Bar */}
        {editor && editor.isActive('table') && (
          <div className="border-border/50 bg-muted/25 flex shrink-0 flex-wrap items-center gap-1 border-b px-3 py-1 text-xs md:px-6">
            <span className="text-muted-foreground mr-1 inline-flex items-center gap-1 font-medium">
              <TableIcon className="size-3.5" />
              Таблица:
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => editor.chain().focus().addRowBefore().run()}
            >
              <Plus className="size-3" />
              <Rows3 className="size-3.5" />
              <span>Выше</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => editor.chain().focus().addRowAfter().run()}
            >
              <Plus className="size-3" />
              <Rows3 className="size-3.5" />
              <span>Ниже</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => editor.chain().focus().deleteRow().run()}
            >
              <Trash2 className="size-3" />
              <span>Строку</span>
            </Button>

            <div className="bg-border mx-1 h-4 w-px shrink-0" />

            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => editor.chain().focus().addColumnBefore().run()}
            >
              <Plus className="size-3" />
              <Columns3 className="size-3.5" />
              <span>Слева</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => editor.chain().focus().addColumnAfter().run()}
            >
              <Plus className="size-3" />
              <Columns3 className="size-3.5" />
              <span>Справа</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => editor.chain().focus().deleteColumn().run()}
            >
              <Trash2 className="size-3" />
              <span>Столбец</span>
            </Button>

            <div className="bg-border mx-1 h-4 w-px shrink-0" />

            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => editor.chain().focus().toggleHeaderRow().run()}
            >
              Шапка
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs"
              disabled={!editor.can().mergeCells()}
              onClick={() => editor.chain().focus().mergeCells().run()}
            >
              <Merge className="size-3.5" />
              <span>Объединить</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs"
              disabled={!editor.can().splitCell()}
              onClick={() => editor.chain().focus().splitCell().run()}
            >
              <Split className="size-3.5" />
              <span>Разделить</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive ml-auto h-7 gap-1 px-2 text-xs"
              onClick={() => editor.chain().focus().deleteTable().run()}
            >
              <Trash2 className="size-3.5" />
              <span>Удалить таблицу</span>
            </Button>
          </div>
        )}

        {/* Link Dialog with Quick Wiki Page Picker */}
        <Dialog open={linkDialogOpen} onOpenChange={setLinkDialogOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Вставить ссылку</DialogTitle>
              <DialogDescription>
                Введите внешний URL или быстро выберите статью вики (оставьте
                пустым для удаления ссылки)
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-1">
              <div className="space-y-1.5">
                <Label htmlFor="wiki-editor-link-input" className="text-xs">
                  Адрес ссылки (URL или путь)
                </Label>
                <Input
                  id="wiki-editor-link-input"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://example.com или /path/to/page"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      applyLink()
                    }
                  }}
                />
              </div>

              {wikiPages.length > 0 && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Быстрый выбор статьи вики</Label>
                  <div className="relative">
                    <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
                    <Input
                      value={linkPageQuery}
                      onChange={(e) => setLinkPageQuery(e.target.value)}
                      placeholder="Поиск статьи по названию или пути..."
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                  <div className="border-border/70 custom-scrollbar max-h-48 overflow-y-auto rounded-md border p-1">
                    {filteredWikiPages.length === 0 ? (
                      <p className="text-muted-foreground px-2 py-3 text-center text-xs">
                        Статьи не найдены
                      </p>
                    ) : (
                      filteredWikiPages.map((item) => {
                        const targetPath = `/${item.path.replace(/^\/+/, '')}`
                        const selected = linkUrl === targetPath
                        return (
                          <button
                            key={item.id}
                            type="button"
                            className={cn(
                              'hover:bg-accent hover:text-accent-foreground flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs transition-colors',
                              selected && 'bg-primary/15 text-primary',
                            )}
                            style={{
                              paddingLeft: `${8 + Math.min(item.depth, 4) * 12}px`,
                            }}
                            onClick={() => {
                              setLinkUrl(targetPath)
                              setLinkTitle(item.title)
                            }}
                            onDoubleClick={() => {
                              applyLink(targetPath, item.title)
                            }}
                          >
                            {item.kind === NODE_KIND_SECTION ? (
                              <Folder className="text-muted-foreground size-3.5 shrink-0" />
                            ) : (
                              <FileText className="text-muted-foreground size-3.5 shrink-0" />
                            )}
                            <span className="min-w-0 flex-1 truncate font-medium">
                              {item.title}
                            </span>
                            <span className="text-muted-foreground max-w-[140px] truncate text-[11px]">
                              {targetPath}
                            </span>
                          </button>
                        )
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Отмена
                </Button>
              </DialogClose>
              <Button type="button" onClick={() => applyLink()}>
                {editor?.isActive('link') ? 'Обновить' : 'Добавить'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Visual WYSIWYG Canvas */}
        <div
          ref={canvasScrollRef}
          className="min-h-0 flex-1 cursor-text overflow-y-auto px-5 py-6 md:px-10 md:py-8"
          style={readingStyles}
          onClick={() => editor?.commands.focus()}
        >
          <EditorContent
            editor={editor}
            className="min-h-full pb-20"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      </div>
    )
  },
)

export default VisualWikiEditor
