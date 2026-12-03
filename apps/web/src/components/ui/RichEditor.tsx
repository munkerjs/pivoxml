"use client";
import * as React from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import { Bold, Italic, Strikethrough, Heading1, Heading2, Heading3, List, ListOrdered, Quote, Link2, Unlink, Undo, Redo, Code2 } from "lucide-react";
import { cn } from "@/lib/utils";

function ToolBtn({ active, disabled, onClick, title, children }: { active?: boolean; disabled?: boolean; onClick: () => void; title: string; children: React.ReactNode }) {
  return (
    <button type="button" title={title} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}
      className={cn("flex size-8 items-center justify-center rounded hover:bg-accent disabled:opacity-40", active && "bg-accent text-accent-foreground")}>
      {children}
    </button>
  );
}
const Sep = () => <div className="mx-0.5 my-1 w-px bg-border" />;

/**
 * Tiptap zengin editör; HTML çıktısını `name` adlı gizli input'a yazar.
 * injectNonce her değiştiğinde injectHtml editöre programatik yazılır (ör. AI ile Doldur).
 * injectImageNonce her değiştiğinde injectImage ({src, alt}) imleç konumuna görsel olarak eklenir.
 */
export function RichEditor({ name, defaultValue = "", injectHtml, injectNonce, injectImage, injectImageNonce, minHeightClass, onChange }: { name: string; defaultValue?: string; injectHtml?: string; injectNonce?: number; injectImage?: { src: string; alt?: string }; injectImageNonce?: number; /** Düzenleme alanı en az yüksekliği (Tailwind sınıfı); varsayılan min-h-[220px]. */ minHeightClass?: string; /** Denetimli kullanım (form dışı, ör. tema ayarları): her değişiklikte HTML. */ onChange?: (html: string) => void }) {
  const [html, setHtmlState] = React.useState(defaultValue);
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;
  const setHtml = React.useCallback((h: string) => { setHtmlState(h); onChangeRef.current?.(h); }, []);
  const [source, setSource] = React.useState(false); // HTML kaynak (kod) görünümü
  const editor = useEditor({
    extensions: [
      StarterKit,
      Link.configure({ openOnClick: false, autolink: true, HTMLAttributes: { class: "text-primary underline", rel: "noopener noreferrer", target: "_blank" } }),
      Image.configure({ inline: false, HTMLAttributes: { class: "rounded-md max-w-full h-auto" } }),
    ],
    content: defaultValue,
    immediatelyRender: false,
    onUpdate: ({ editor }) => setHtml(editor.getHTML()),
    editorProps: { attributes: { class: cn("prose prose-sm max-w-none p-3 focus:outline-none dark:prose-invert", minHeightClass ?? "min-h-[220px]") } },
  });

  React.useEffect(() => {
    if (injectNonce && editor && injectHtml != null) { editor.commands.setContent(injectHtml); setHtml(injectHtml); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [injectNonce]);

  React.useEffect(() => {
    if (injectImageNonce && editor && injectImage?.src) {
      editor.chain().focus().setImage({ src: injectImage.src, alt: injectImage.alt ?? "" }).run();
      setHtml(editor.getHTML());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [injectImageNonce]);

  const setLink = React.useCallback(() => {
    if (!editor) return;
    const prev = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Bağlantı URL'si", prev ?? "https://");
    if (url === null) return;
    if (url === "") { editor.chain().focus().extendMarkRange("link").unsetLink().run(); return; }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
  }, [editor]);

  if (!editor) return <div className="min-h-[260px] rounded-md border bg-muted/30" />;

  return (
    <div className="rounded-md border">
      <div className="flex flex-wrap items-center gap-0.5 border-b p-1">
        <ToolBtn title="Kalın" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}><Bold className="size-4" /></ToolBtn>
        <ToolBtn title="İtalik" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic className="size-4" /></ToolBtn>
        <ToolBtn title="Üstü çizili" active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough className="size-4" /></ToolBtn>
        <Sep />
        <ToolBtn title="Başlık 1" active={editor.isActive("heading", { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}><Heading1 className="size-4" /></ToolBtn>
        <ToolBtn title="Başlık 2" active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 className="size-4" /></ToolBtn>
        <ToolBtn title="Başlık 3" active={editor.isActive("heading", { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}><Heading3 className="size-4" /></ToolBtn>
        <Sep />
        <ToolBtn title="Madde işaretli liste" active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}><List className="size-4" /></ToolBtn>
        <ToolBtn title="Numaralı liste" active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered className="size-4" /></ToolBtn>
        <ToolBtn title="Alıntı" active={editor.isActive("blockquote")} onClick={() => editor.chain().focus().toggleBlockquote().run()}><Quote className="size-4" /></ToolBtn>
        <Sep />
        <ToolBtn title="Bağlantı ekle" active={editor.isActive("link")} onClick={setLink}><Link2 className="size-4" /></ToolBtn>
        <ToolBtn title="Bağlantıyı kaldır" disabled={!editor.isActive("link")} onClick={() => editor.chain().focus().unsetLink().run()}><Unlink className="size-4" /></ToolBtn>
        <Sep />
        <ToolBtn title="Geri al" disabled={source || !editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}><Undo className="size-4" /></ToolBtn>
        <ToolBtn title="Yinele" disabled={source || !editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}><Redo className="size-4" /></ToolBtn>
        <div className="ml-auto"><ToolBtn title="Kod ile gör/düzenle (HTML)" active={source} onClick={() => { if (source) editor.commands.setContent(html); setSource((s) => !s); }}><Code2 className="size-4" /></ToolBtn></div>
      </div>
      {source
        ? <textarea value={html} onChange={(e) => setHtml(e.target.value)} spellCheck={false} className="min-h-[220px] w-full resize-y bg-transparent p-3 font-mono text-xs leading-relaxed focus:outline-none" />
        : <EditorContent editor={editor} />}
      <input type="hidden" name={name} value={html} />
    </div>
  );
}
