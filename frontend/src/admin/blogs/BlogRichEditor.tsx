import { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import Color from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import Image from '@tiptap/extension-image';
import LinkExtension from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import TextAlign from '@tiptap/extension-text-align';
import TextStyle from '@tiptap/extension-text-style';
import Underline from '@tiptap/extension-underline';
import Youtube from '@tiptap/extension-youtube';
import CharacterCount from '@tiptap/extension-character-count';
import StarterKit from '@tiptap/starter-kit';
import { useQuery } from '@tanstack/react-query';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Code, Code2, Eraser, ExternalLink,
  ImagePlus, IndentDecrease, IndentIncrease, Italic, Link2, List, ListOrdered, Maximize2,
  Minimize2, Minus, Quote, Redo2, Strikethrough, Table2, Trash2, Underline as UnderlineIcon, Undo2, Video,
} from 'lucide-react';
import { validateSafeLinkUrl, type BlogMediaItem } from '@/shared';
import { get, http, messageOf } from '@/api/client';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/context/ToastContext';

const BlogLinkExtension = LinkExtension.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      'data-link-type': { default: null },
      rel: { default: null },
      target: { default: null },
    };
  },
});

const BlogImageExtension = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      'data-align': { default: 'center' },
      width: { default: null },
    };
  },
});

interface InternalTarget { label: string; url: string; kind: string }

const COLORS = ['#FFFFFF', '#172554', '#244FC5', '#9333EA', '#B84BE0', '#DC2626', '#059669', '#D97706'];
const HIGHLIGHTS = ['', '#FEF08A', '#DDD6FE', '#BFDBFE', '#BBF7D0', '#FED7AA'];

export function BlogRichEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (html: string) => void;
}) {
  const toast = useToast();
  const [fullscreen, setFullscreen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [imageOpen, setImageOpen] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const lastExternalValue = useRef(value);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3, 4, 5, 6] } }),
      Underline,
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      BlogLinkExtension.configure({ openOnClick: false, autolink: true }),
      BlogImageExtension.configure({ inline: false, allowBase64: false }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Youtube.configure({ nocookie: true, modestBranding: true }),
      Placeholder.configure({ placeholder: 'Write your article here. Use H2/H3 headings, lists, links, images, and callouts…' }),
      CharacterCount,
    ],
    content: value || '',
    editorProps: {
      attributes: {
        class: 'udx-editor-prose min-h-[420px] px-5 py-4 focus:outline-none',
      },
      handleDrop: (_view, event) => {
        const files = event.dataTransfer?.files;
        if (files && files.length > 0 && files[0].type.startsWith('image/')) {
          event.preventDefault();
          void uploadInlineImage(files[0]);
          return true;
        }
        return false;
      },
      handlePaste: (_view, event) => {
        const items = event.clipboardData?.items;
        if (items) {
          for (const item of items) {
            if (item.type.startsWith('image/')) {
              const f = item.getAsFile();
              if (f) {
                event.preventDefault();
                void uploadInlineImage(f);
                return true;
              }
            }
          }
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      lastExternalValue.current = html;
      onChange(html);
    },
  });

  useEffect(() => {
    if (!editor) return;
    if (value !== lastExternalValue.current && value !== editor.getHTML()) {
      lastExternalValue.current = value;
      editor.commands.setContent(value || '', false);
    }
  }, [value, editor]);

  const uploadInlineImage = async (file: File) => {
    if (!editor) return;
    const body = new FormData();
    body.append('image', file);
    try {
      const res = await http.post('/admin/blogs/media/upload', body, { timeout: 60_000 });
      const media = res.data.data as BlogMediaItem;
      editor.chain().focus().setImage({ src: media.url, alt: file.name.replace(/\.[^.]+$/, '') }).run();
      toast('Image inserted into content.');
    } catch (e) {
      toast(messageOf(e), 'error');
    }
  };

  if (!editor) return null;

  const headingLevel = [1, 2, 3, 4, 5, 6].find((lvl) => editor.isActive('heading', { level: lvl }));
  const currentBlock = headingLevel ? `h${headingLevel}` : 'p';

  const ToolBtn = ({
    active = false,
    disabled = false,
    title,
    onClick,
    children,
  }: {
    active?: boolean;
    disabled?: boolean;
    title: string;
    onClick: () => void;
    children: React.ReactNode;
  }) => (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`grid size-8 place-items-center rounded-lg border text-xs transition-colors disabled:opacity-35 ${
        active
          ? 'border-[#B84BE0] bg-[#B84BE0]/20 text-[#e879f9]'
          : 'border-transparent hover:bg-white/10'
      }`}
    >
      {children}
    </button>
  );

  const words = editor.storage.characterCount.words();
  const chars = editor.storage.characterCount.characters();

  return (
    <div
      className={`overflow-hidden rounded-2xl border ${fullscreen ? 'fixed inset-3 z-50 flex flex-col shadow-2xl' : 'relative'}`}
      style={{ background: 'var(--a-card)', borderColor: 'var(--a-border-strong)' }}
    >
      {/* Rich Text Toolbar */}
      <div
        className="flex flex-wrap items-center gap-1 border-b px-3 py-2"
        style={{ background: 'var(--a-card-2)', borderColor: 'var(--a-border)' }}
        role="toolbar"
        aria-label="Blog rich text formatting toolbar"
      >
        <ToolBtn title="Undo" disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}>
          <Undo2 className="size-4" />
        </ToolBtn>
        <ToolBtn title="Redo" disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}>
          <Redo2 className="size-4" />
        </ToolBtn>

        <span className="mx-1 h-5 w-px" style={{ background: 'var(--a-border-strong)' }} />

        <select
          aria-label="Block heading level"
          value={currentBlock}
          onChange={(e) => {
            const val = e.target.value;
            if (val === 'p') editor.chain().focus().setParagraph().run();
            else editor.chain().focus().toggleHeading({ level: Number(val.slice(1)) as 1 | 2 | 3 | 4 | 5 | 6 }).run();
          }}
          className="h-8 rounded-lg border px-2 text-xs font-medium outline-none"
          style={{ background: 'var(--a-input)', borderColor: 'var(--a-border-strong)', color: 'var(--a-text)' }}
        >
          <option value="p">Paragraph</option>
          <option value="h1">Heading 1 (H1)</option>
          <option value="h2">Heading 2 (H2)</option>
          <option value="h3">Heading 3 (H3)</option>
          <option value="h4">Heading 4 (H4)</option>
          <option value="h5">Heading 5 (H5)</option>
          <option value="h6">Heading 6 (H6)</option>
        </select>

        <span className="mx-1 h-5 w-px" style={{ background: 'var(--a-border-strong)' }} />

        <ToolBtn title="Bold (Ctrl+B)" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}>
          <Bold className="size-4" />
        </ToolBtn>
        <ToolBtn title="Italic (Ctrl+I)" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}>
          <Italic className="size-4" />
        </ToolBtn>
        <ToolBtn title="Underline (Ctrl+U)" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}>
          <UnderlineIcon className="size-4" />
        </ToolBtn>
        <ToolBtn title="Strikethrough" active={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()}>
          <Strikethrough className="size-4" />
        </ToolBtn>
        <ToolBtn title="Inline code" active={editor.isActive('code')} onClick={() => editor.chain().focus().toggleCode().run()}>
          <Code className="size-4" />
        </ToolBtn>

        <select
          aria-label="Text color"
          value=""
          onChange={(e) => {
            if (e.target.value === 'reset') editor.chain().focus().unsetColor().run();
            else if (e.target.value) editor.chain().focus().setColor(e.target.value).run();
          }}
          className="h-8 rounded-lg border px-1.5 text-xs outline-none"
          style={{ background: 'var(--a-input)', borderColor: 'var(--a-border-strong)', color: 'var(--a-text)' }}
        >
          <option value="">Color</option>
          <option value="reset">Default</option>
          {COLORS.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>

        <select
          aria-label="Highlight color"
          value=""
          onChange={(e) => {
            if (e.target.value === 'reset') editor.chain().focus().unsetHighlight().run();
            else if (e.target.value) editor.chain().focus().setHighlight({ color: e.target.value }).run();
          }}
          className="h-8 rounded-lg border px-1.5 text-xs outline-none"
          style={{ background: 'var(--a-input)', borderColor: 'var(--a-border-strong)', color: 'var(--a-text)' }}
        >
          <option value="">Highlight</option>
          <option value="reset">None</option>
          {HIGHLIGHTS.filter(Boolean).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>

        <ToolBtn title="Clear formatting" onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}>
          <Eraser className="size-4" />
        </ToolBtn>

        <span className="mx-1 h-5 w-px" style={{ background: 'var(--a-border-strong)' }} />

        <ToolBtn title="Align left" active={editor.isActive({ textAlign: 'left' })} onClick={() => editor.chain().focus().setTextAlign('left').run()}>
          <AlignLeft className="size-4" />
        </ToolBtn>
        <ToolBtn title="Align center" active={editor.isActive({ textAlign: 'center' })} onClick={() => editor.chain().focus().setTextAlign('center').run()}>
          <AlignCenter className="size-4" />
        </ToolBtn>
        <ToolBtn title="Align right" active={editor.isActive({ textAlign: 'right' })} onClick={() => editor.chain().focus().setTextAlign('right').run()}>
          <AlignRight className="size-4" />
        </ToolBtn>
        <ToolBtn title="Justify" active={editor.isActive({ textAlign: 'justify' })} onClick={() => editor.chain().focus().setTextAlign('justify').run()}>
          <AlignJustify className="size-4" />
        </ToolBtn>

        <span className="mx-1 h-5 w-px" style={{ background: 'var(--a-border-strong)' }} />

        <ToolBtn title="Bullet list" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}>
          <List className="size-4" />
        </ToolBtn>
        <ToolBtn title="Ordered list" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
          <ListOrdered className="size-4" />
        </ToolBtn>
        <ToolBtn title="Indent list item" disabled={!editor.can().sinkListItem('listItem')} onClick={() => editor.chain().focus().sinkListItem('listItem').run()}>
          <IndentIncrease className="size-4" />
        </ToolBtn>
        <ToolBtn title="Outdent list item" disabled={!editor.can().liftListItem('listItem')} onClick={() => editor.chain().focus().liftListItem('listItem').run()}>
          <IndentDecrease className="size-4" />
        </ToolBtn>
        <ToolBtn title="Blockquote" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
          <Quote className="size-4" />
        </ToolBtn>
        <ToolBtn title="Code block" active={editor.isActive('codeBlock')} onClick={() => editor.chain().focus().toggleCodeBlock().run()}>
          <Code2 className="size-4" />
        </ToolBtn>
        <ToolBtn title="Horizontal divider" onClick={() => editor.chain().focus().setHorizontalRule().run()}>
          <Minus className="size-4" />
        </ToolBtn>

        <span className="mx-1 h-5 w-px" style={{ background: 'var(--a-border-strong)' }} />

        <ToolBtn title="Insert or edit link" active={editor.isActive('link')} onClick={() => setLinkOpen(true)}>
          <Link2 className="size-4" />
        </ToolBtn>
        <ToolBtn title="Insert image" onClick={() => setImageOpen(true)}>
          <ImagePlus className="size-4" />
        </ToolBtn>
        <ToolBtn title="Embed YouTube video" onClick={() => setVideoOpen(true)}>
          <Video className="size-4" />
        </ToolBtn>
        <ToolBtn
          title="Insert 3x3 table"
          active={editor.isActive('table')}
          onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
        >
          <Table2 className="size-4" />
        </ToolBtn>
        {editor.isActive('table') && (
          <ToolBtn title="Delete table" onClick={() => editor.chain().focus().deleteTable().run()}>
            <Trash2 className="size-4 text-red-400" />
          </ToolBtn>
        )}

        <div className="ml-auto flex items-center gap-1">
          <ToolBtn title={fullscreen ? 'Exit full screen' : 'Full screen editor'} active={fullscreen} onClick={() => setFullscreen(!fullscreen)}>
            {fullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </ToolBtn>
        </div>
      </div>

      {/* Editable Content Surface */}
      <div className={`${fullscreen ? 'flex-1 overflow-y-auto' : 'max-h-[680px] overflow-y-auto'}`}>
        <EditorContent editor={editor} />
      </div>

      {/* Footer Status & Word Count */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-xs"
        style={{ background: 'var(--a-card-2)', borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}
      >
        <span>Tip: Paste or drop JPG/PNG/WebP/AVIF images directly into the editor. Use H2/H3 sections to generate the public Table of Contents.</span>
        <span className="tabular-nums font-medium">{words} words · {chars} characters</span>
      </div>

      <LinkInsertModal
        open={linkOpen}
        onClose={() => setLinkOpen(false)}
        editor={editor}
      />
      <ImageInsertModal
        open={imageOpen}
        onClose={() => setImageOpen(false)}
        editor={editor}
      />
      <VideoEmbedModal
        open={videoOpen}
        onClose={() => setVideoOpen(false)}
        editor={editor}
      />
    </div>
  );
}

function LinkInsertModal({ open, onClose, editor }: { open: boolean; onClose: () => void; editor: NonNullable<ReturnType<typeof useEditor>> }) {
  const [linkType, setLinkType] = useState<'internal' | 'external'>('internal');
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [newTab, setNewTab] = useState(false);
  const [nofollow, setNofollow] = useState(false);
  const [sponsored, setSponsored] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const targetsQuery = useQuery({
    queryKey: ['admin', 'blog-internal-targets', search],
    queryFn: () => get<InternalTarget[]>('/admin/blogs/internal-targets', { q: search || undefined }),
    enabled: open && linkType === 'internal',
  });

  useEffect(() => {
    if (!open) return;
    const attrs = editor.getAttributes('link');
    const selectedText = editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, ' ');
    setText(selectedText);
    const existingHref = attrs.href ?? '';
    setUrl(existingHref);
    const inferredInternal = existingHref.startsWith('/') || attrs['data-link-type'] === 'internal' || !existingHref;
    setLinkType(inferredInternal ? 'internal' : 'external');
    setNewTab(attrs.target === '_blank' || !inferredInternal);
    const rel = String(attrs.rel ?? '');
    setNofollow(rel.includes('nofollow'));
    setSponsored(rel.includes('sponsored'));
    setError('');
  }, [open, editor]);

  const apply = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = url.trim();
    if (!validateSafeLinkUrl(cleaned, linkType === 'internal')) {
      setError(linkType === 'internal' ? 'Enter a relative URL starting with / or pick an internal page below.' : 'Enter a valid http:// or https:// URL.');
      return;
    }
    const relParts: string[] = [];
    if (newTab) relParts.push('noopener', 'noreferrer');
    if (nofollow) relParts.push('nofollow');
    if (sponsored) relParts.push('sponsored');
    const attrs = {
      href: cleaned,
      target: newTab ? '_blank' : null,
      rel: relParts.length ? relParts.join(' ') : null,
      'data-link-type': linkType,
    };

    const chain = editor.chain().focus();
    if (text.trim() && editor.state.selection.empty) {
      chain.insertContent({
        type: 'text',
        text: text.trim(),
        marks: [{ type: 'link', attrs }],
      }).run();
    } else {
      chain.extendMarkRange('link').setLink(attrs).run();
    }
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Insert / Edit Link" wide>
      <form onSubmit={apply} className="space-y-4">
        <div className="flex gap-2">
          {(['internal', 'external'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => { setLinkType(t); setNewTab(t === 'external'); setError(''); }}
              className={`rounded-xl px-4 py-2 text-xs font-semibold capitalize ${linkType === t ? 'bg-[#B84BE0] text-white' : 'a-btn-ghost'}`}
            >
              {t} link
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Display Text</label>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Anchor text (uses selection if highlighted)" className="a-input text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">{linkType === 'internal' ? 'Internal Path' : 'External URL (https://)'}</label>
            <input required value={url} onChange={(e) => { setUrl(e.target.value); setError(''); }} placeholder={linkType === 'internal' ? '/blog/keep-an-error-book' : 'https://example.com'} className="a-input text-sm" />
          </div>
        </div>

        {linkType === 'internal' && (
          <div className="rounded-xl border p-3" style={{ background: 'var(--a-card-2)', borderColor: 'var(--a-border)' }}>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search published blogs, courses, or pages…"
              className="a-input !min-h-9 text-xs"
            />
            <div className="mt-2 max-h-40 divide-y overflow-y-auto" style={{ borderColor: 'var(--a-border)' }}>
              {(targetsQuery.data ?? []).map((item) => (
                <button
                  key={item.url}
                  type="button"
                  onClick={() => { setUrl(item.url); if (!text) setText(item.label); setError(''); }}
                  className="flex w-full items-center justify-between gap-2 px-2 py-2 text-left text-xs hover:bg-white/5"
                >
                  <span className="truncate font-medium">{item.label}</span>
                  <span className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px]" style={{ color: 'var(--a-muted)' }}>{item.kind} · {item.url}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-5 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={newTab} onChange={(e) => setNewTab(e.target.checked)} />
            Open in new tab
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={nofollow} onChange={(e) => setNofollow(e.target.checked)} />
            rel="nofollow"
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={sponsored} onChange={(e) => setSponsored(e.target.checked)} />
            rel="sponsored"
          </label>
        </div>

        {error && <p className="text-xs text-red-400">{error}</p>}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          {editor.isActive('link') ? (
            <button type="button" onClick={() => { editor.chain().focus().unsetLink().run(); onClose(); }} className="a-btn-ghost px-3 py-1.5 text-xs text-red-400">
              Remove Link
            </button>
          ) : <span />}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="a-btn-ghost px-4 py-2 text-xs">Cancel</button>
            <button type="submit" className="a-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold">
              <ExternalLink className="size-3.5" />Apply Link
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function ImageInsertModal({ open, onClose, editor }: { open: boolean; onClose: () => void; editor: NonNullable<ReturnType<typeof useEditor>> }) {
  const toast = useToast();
  const [src, setSrc] = useState('');
  const [alt, setAlt] = useState('');
  const [title, setTitle] = useState('');
  const [align, setAlign] = useState<'left' | 'center' | 'right' | 'full'>('center');
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const mediaQuery = useQuery({
    queryKey: ['admin', 'blog-media'],
    queryFn: () => get<BlogMediaItem[]>('/admin/blogs/media'),
    enabled: open,
  });

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      const form = new FormData();
      form.append('image', file);
      const res = await http.post('/admin/blogs/media/upload', form, { timeout: 60_000 });
      const media = res.data.data as BlogMediaItem;
      setSrc(media.url);
      if (!alt) setAlt(file.name.replace(/\.[^.]+$/, ''));
      await mediaQuery.refetch();
      toast('Image uploaded.');
    } catch (e) {
      toast(messageOf(e), 'error');
    } finally {
      setUploading(false);
    }
  };

  const insert = (e: React.FormEvent) => {
    e.preventDefault();
    if (!src.trim()) return;
    editor.chain().focus().setImage({ src: src.trim(), alt: alt.trim(), title: title.trim() || undefined }).run();
    editor.chain().focus().updateAttributes('image', { 'data-align': align }).run();
    setSrc(''); setAlt(''); setTitle('');
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Insert Content Image" wide>
      <form onSubmit={insert} className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden onChange={(e) => { if (e.target.files?.[0]) void handleUpload(e.target.files[0]); e.target.value = ''; }} />
          <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="a-btn-accent px-4 py-2 text-xs font-semibold">
            {uploading ? 'Uploading…' : 'Upload JPG / PNG / WebP / AVIF'}
          </button>
          <input value={src} onChange={(e) => setSrc(e.target.value)} placeholder="Or paste image URL (https:// or /api/v1/media/...)" className="a-input min-w-60 flex-1 text-sm" />
        </div>

        {(mediaQuery.data ?? []).length > 0 && (
          <div>
            <p className="mb-2 text-xs font-medium" style={{ color: 'var(--a-muted)' }}>Media Library (click to select)</p>
            <div className="grid max-h-36 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-6">
              {(mediaQuery.data ?? []).map((m) => (
                <button
                  key={m.assetId}
                  type="button"
                  onClick={() => { setSrc(m.url); if (!alt) setAlt(m.originalName.replace(/\.[^.]+$/, '')); }}
                  className={`overflow-hidden rounded-lg border p-0.5 ${src === m.url ? 'border-[#B84BE0] ring-2 ring-[#B84BE0]/40' : ''}`}
                  style={{ borderColor: 'var(--a-border)' }}
                >
                  <img src={m.url} alt={m.originalName} className="h-14 w-full rounded object-cover" />
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium">Alt Text (SEO & Accessibility)</label>
            <input required value={alt} onChange={(e) => setAlt(e.target.value)} placeholder="Describe the image" className="a-input text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Caption / Title (optional)</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Optional caption" className="a-input text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Alignment</label>
            <select value={align} onChange={(e) => setAlign(e.target.value as any)} className="a-input text-sm">
              <option value="center">Center</option>
              <option value="left">Left</option>
              <option value="right">Right</option>
              <option value="full">Full width</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="a-btn-ghost px-4 py-2 text-xs">Cancel</button>
          <button type="submit" disabled={!src.trim()} className="a-btn-accent px-4 py-2 text-xs font-semibold">Insert Image</button>
        </div>
      </form>
    </Modal>
  );
}

function VideoEmbedModal({ open, onClose, editor }: { open: boolean; onClose: () => void; editor: NonNullable<ReturnType<typeof useEditor>> }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const parsed = new URL(url.trim());
      if (!/(youtube\.com|youtu\.be)$/i.test(parsed.hostname.replace(/^www\./, ''))) {
        setError('Only YouTube URLs are permitted for inline embeds.');
        return;
      }
      editor.commands.setYoutubeVideo({ src: url.trim(), width: 640, height: 360 });
      setUrl(''); setError('');
      onClose();
    } catch {
      setError('Enter a valid YouTube URL.');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Embed YouTube Video">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium">YouTube Video URL</label>
          <input required value={url} onChange={(e) => { setUrl(e.target.value); setError(''); }} placeholder="https://www.youtube.com/watch?v=..." className="a-input text-sm" />
        </div>
        {error && <p className="text-xs text-red-400">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="a-btn-ghost px-4 py-2 text-xs">Cancel</button>
          <button type="submit" className="a-btn-accent px-4 py-2 text-xs font-semibold">Embed Video</button>
        </div>
      </form>
    </Modal>
  );
}
