"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Download,
  Paperclip,
  X,
  FileText,
  History,
  Loader2,
  Plus,
  ArrowUp,
  Search,
  ChevronDown,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { AssistantModelOption } from "@/lib/assistant/model-options";
import type {
  AssistantConversation,
  AssistantMessage,
  AssistantThread,
} from "@/lib/assistant/types";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import {
  deleteAssistantConversation,
  getAssistantConversation,
  listAssistantConversations,
  sendAssistantMessage,
} from "./actions";

const suggestions = [
  "Son 7 günde eklenen ürünlerim için tanıtım planı hazırla.",
  "Stoğu bulunan ürünlerimden kampanya adayları öner.",
  "Marka ve kategorilere göre SEO fırsatlarını incele.",
  "Kraf ürünlerime uygun bir haftalık sosyal medya planı hazırla.",
];
const formatDate = (value: string) =>
  new Date(value).toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const cost = (value: number | null) =>
  value == null
    ? "Hesaplanamadı"
    : `${value.toLocaleString("en-US", { minimumFractionDigits: 6, maximumFractionDigits: 6 })} USD`;
const draftKey = (id: string | null) => id ?? "new";
// Sunucunun verdiği kaynaklarda da yalnız uygulama içi gezinmeye izin verilir.
const internalHref = (href: string) =>
  /^\/(?!\/)/.test(href) && !/[\\\u0000-\u0020]/.test(href);

function Message({ message }: { message: AssistantMessage }) {
  const assistant = message.role === "assistant";
  return (
    <article
      className={`min-w-0 ${assistant ? "mr-auto w-full" : "ml-auto max-w-[90%] sm:max-w-[80%]"}`}
    >
      {assistant && (
        <div className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
          <span className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Sparkles className="size-3.5" />
          </span>
          Pivo Asistan
        </div>
      )}
      <div
        className={
          assistant ? "sm:pl-9" : "rounded-2xl rounded-br-md bg-muted px-4 py-2.5"
        }
      >
        <p className="whitespace-pre-wrap break-words text-sm leading-6 [overflow-wrap:anywhere]">
          {message.content}
        </p>
        {!!message.attachments?.length && (
          <div className="mt-2 flex flex-wrap gap-2">
            {message.attachments.map((a, i) => (
              <span
                key={i}
                className="inline-flex max-w-full items-center gap-1 rounded-lg border px-2 py-1 text-xs"
              >
                <FileText className="size-3 shrink-0" />
                <span className="truncate">{a.name}</span>
                <span className="shrink-0 text-muted-foreground">
                  {Math.ceil(a.size / 1024)} KB
                </span>
              </span>
            ))}
          </div>
        )}
        {assistant && !!message.sources.length && (
          <div className="mt-3 flex flex-wrap gap-2">
            {message.sources
              .filter(source => internalHref(source.href) && source.href.startsWith("/api/assistant/export/"))
              .map((source, index) => (
                <a
                  key={`dl-${index}`}
                  href={source.href}
                  download
                  className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  <Download className="size-3.5 shrink-0" />
                  {source.label}
                </a>
              ))}
            {message.sources
              .filter(source => internalHref(source.href) && !source.href.startsWith("/api/assistant/export/"))
              .map((source, index) => (
                <Link
                  key={`${source.href}-${index}`}
                  className="max-w-full rounded-full border bg-background px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [overflow-wrap:anywhere]"
                  href={source.href}
                >
                  {source.label}
                </Link>
              ))}
          </div>
        )}
        {assistant && (
          <details className="mt-3 text-xs text-muted-foreground">
            <summary className="w-fit cursor-pointer list-none rounded-md py-1 hover:text-foreground">
              <span className="inline-flex items-center gap-1">
                Yanıt ayrıntıları <ChevronDown className="size-3" />
              </span>
            </summary>
            <div className="mt-1 space-y-1 border-l pl-3">
              <p>{formatDate(message.createdAt)}</p>
              {message.modelLabel && <p>Model: {message.modelLabel}</p>}
              {message.observedAt && (
                <p>Veri kontrolü: {formatDate(message.observedAt)}</p>
              )}
              <p>
                {message.inputTokens.toLocaleString("tr-TR")} girdi ·{" "}
                {message.outputTokens.toLocaleString("tr-TR")} çıktı token ·{" "}
                {cost(message.costUsd)}
              </p>
            </div>
          </details>
        )}
      </div>
    </article>
  );
}

export default function AssistantChat({
  initialConversations,
  models,
  defaultModelId,
}: {
  initialConversations: AssistantConversation[];
  models: AssistantModelOption[];
  defaultModelId: string | null;
}) {
  const [modelId, setModelId] = useState(
    models.find(m => m.id === defaultModelId)?.id ?? models[0]?.id ?? ""
  );
  const [responseStyle, setResponseStyle] = useState<
    "short" | "standard" | "detailed"
  >("standard");
  const [files, setFiles] = useState<File[]>([]);
  const fileDrafts = useRef<Record<string, File[]>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const configured = !!models.length;
  const [conversations, setConversations] = useState(initialConversations);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [thread, setThread] = useState<AssistantThread | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const mounted = useRef(true);
  const sequence = useRef(0);
  const actionLock = useRef(false);
  const drafts = useRef<Record<string, string>>({});
  const retries = useRef<
    Record<string, { signature: string; requestId: string }>
  >({});
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const busy = sending || deleting;
  const visibleConversations = conversations.filter(c =>
    c.title
      .toLocaleLowerCase("tr-TR")
      .includes(historySearch.toLocaleLowerCase("tr-TR"))
  );

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      sequence.current++;
    };
  }, []);
  useEffect(() => {
    if (thread?.messages.length || sending)
      endRef.current?.scrollIntoView({ block: "nearest" });
  }, [thread?.messages.length, sending]);

  useEffect(() => {
    const input = inputRef.current;
    if (input) {
      input.style.height = "auto";
      input.style.height = Math.min(input.scrollHeight, 160) + "px";
    }
  }, [draft]);

  function changeDraft(value: string) {
    drafts.current[draftKey(activeId)] = value;
    setDraft(value);
  }

  async function selectConversation(id: string | null) {
    if (actionLock.current) return;
    const request = ++sequence.current;
    setActiveId(id);
    setThread(null);
    setError("");
    setDraft(drafts.current[draftKey(id)] ?? "");
    setFiles(fileDrafts.current[draftKey(id)] ?? []);
    setHistoryOpen(false);
    setLoading(id !== null);
    if (!id) {
      inputRef.current?.focus();
      return;
    }
    try {
      const result = await getAssistantConversation(id);
      if (!mounted.current || request !== sequence.current) return;
      setThread(result);
      const last = result?.messages.filter(m => m.role === "assistant").at(-1);
      if (last?.modelId && models.some(m => m.id === last.modelId))
        setModelId(last.modelId);
      if (last?.responseStyle) setResponseStyle(last.responseStyle);
      if (!result)
        setError(
          "Sohbet bulunamadı. Silinmiş olabilir; yeni bir sohbet başlatabilirsiniz."
        );
    } catch (cause) {
      if (mounted.current && request === sequence.current)
        setError(
          cause instanceof Error
            ? cause.message
            : "Sohbet yüklenemedi. Yeniden deneyin."
        );
    } finally {
      if (mounted.current && request === sequence.current) setLoading(false);
    }
  }

  async function send() {
    const message =
      draft.trim() || (files.length ? "Eklediğim dosyaları incele." : "");
    if (
      !configured ||
      !message ||
      actionLock.current ||
      loading ||
      (activeId && !thread)
    )
      return;
    actionLock.current = true;
    setSending(true);
    setError("");
    const key = draftKey(activeId);
    const previous = retries.current[key];
    const signature = JSON.stringify([
      message,
      modelId,
      responseStyle,
      files.map(f => [f.name, f.size, f.lastModified]),
    ]);
    const requestId =
      previous?.signature === signature
        ? previous.requestId
        : crypto.randomUUID();
    retries.current[key] = { signature, requestId };
    const request = ++sequence.current;
    try {
      const fileData = new FormData();
      files.forEach(f => fileData.append("files", f));
      const response = await sendAssistantMessage(
        {
          conversationId: activeId ?? undefined,
          requestId,
          message,
          modelId,
          responseStyle,
        },
        fileData
      );
      if (!response.ok) throw new Error(response.error);
      const result = response.thread;
      if (!mounted.current || request !== sequence.current) return;
      setThread(result);
      setActiveId(result.conversation.id);
      setConversations(items =>
        [
          result.conversation,
          ...items.filter(item => item.id !== result.conversation.id),
        ].slice(0, 100)
      );
      delete drafts.current[key];
      delete fileDrafts.current[key];
      setFiles([]);
      delete retries.current[key];
      setDraft("");
    } catch (cause) {
      if (mounted.current && request === sequence.current)
        setError(
          `${cause instanceof Error ? cause.message : "Yanıt alınamadı."} Mesajınız korunuyor.`
        );
      try {
        const updatedConversations = await listAssistantConversations();
        if (mounted.current && request === sequence.current)
          setConversations(updatedConversations);
      } catch {
        /* İlk hatayı ve yeniden denenecek mesajı koru. */
      }
    } finally {
      actionLock.current = false;
      if (mounted.current && request === sequence.current) {
        setSending(false);
        inputRef.current?.focus();
      }
    }
  }

  async function removeConversation(conversation: AssistantConversation) {
    if (actionLock.current || loading) return;
    actionLock.current = true;
    setDeleting(true);
    try {
      const confirmed = await confirmDialog({
        title: "Sohbet silinsin mi?",
        text: `“${conversation.title}” ve içindeki mesajlar silinecek.`,
        confirmText: "Sohbeti sil",
        danger: true,
      });
      if (!confirmed || !mounted.current) return;
      await deleteAssistantConversation(conversation.id);
      if (!mounted.current) return;
      setConversations(items =>
        items.filter(item => item.id !== conversation.id)
      );
      delete drafts.current[conversation.id];
      delete fileDrafts.current[conversation.id];
      delete retries.current[conversation.id];
      if (activeId === conversation.id) {
        sequence.current++;
        setActiveId(null);
        setThread(null);
        setDraft(drafts.current.new ?? "");
        setFiles(fileDrafts.current.new ?? []);
        setError("");
      }
    } catch (cause) {
      if (mounted.current)
        setError(
          cause instanceof Error
            ? cause.message
            : "Sohbet silinemedi. Yeniden deneyin."
        );
    } finally {
      actionLock.current = false;
      if (mounted.current) setDeleting(false);
    }
  }

  const replies =
    thread?.messages.filter(message => message.role === "assistant") ?? [];
  const totalCost =
    (activeId && !thread) || replies.some(message => message.costUsd === null)
      ? null
      : replies.reduce((sum, message) => sum + (message.costUsd ?? 0), 0);
  const totalTokens = replies.reduce(
    (sum, message) => sum + message.inputTokens + message.outputTokens,
    0
  );

  return (
    <div className="min-w-0 space-y-3">
      {!configured && (
        <Card className="gap-2 p-4">
          <p className="text-sm">
            Sohbet başlatmak için bir yapay zekâ modeli ve API anahtarı
            tanımlayın.
          </p>
          <Link
            href="/tools/ai"
            className="text-sm font-medium text-primary hover:underline"
          >
            Yapay zekâ ayarlarını aç
          </Link>
        </Card>
      )}
      <div className="relative grid h-[calc(100dvh-150px)] min-h-[520px] max-h-[960px] min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm md:grid-cols-[240px_minmax(0,1fr)]">
        <aside
          id="assistant-history"
          className={`${historyOpen ? "absolute inset-y-0 left-0 z-20 flex w-[min(280px,85%)] shadow-xl" : "hidden"} min-h-0 flex-col gap-4 border-r bg-card p-3 md:static md:flex md:w-auto md:bg-muted/30 md:shadow-none`}
          aria-label="Sohbet geçmişi"
        >
          <Button
            variant="outline"
            className="justify-start rounded-xl"
            disabled={busy}
            onClick={() => void selectConversation(null)}
          >
            <Plus className="size-4" />
            Yeni sohbet
          </Button>
          <label className="flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-muted-foreground">
            <Search className="size-3.5 shrink-0" />
            <input
              aria-label="Sohbetlerde ara"
              value={historySearch}
              onChange={e => setHistorySearch(e.target.value)}
              placeholder="Sohbetlerde ara"
              className="min-w-0 w-full bg-transparent text-xs text-foreground outline-none"
            />
          </label>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <h2 className="mb-2 px-2 text-xs font-medium text-muted-foreground">
              Sohbetleriniz
            </h2>
            {!visibleConversations.length && (
              <p className="px-2 py-3 text-xs text-muted-foreground">
                {historySearch
                  ? "Eşleşen sohbet bulunamadı."
                  : "İlk fikrinizle başlayalım. Sohbetleriniz burada saklanır."}
              </p>
            )}
            {visibleConversations.map(conversation => (
              <div
                key={conversation.id}
                className={`group mb-1 flex min-w-0 items-center gap-1 rounded-xl ${activeId === conversation.id ? "bg-accent" : "hover:bg-muted"}`}
              >
                <button
                  type="button"
                  disabled={busy}
                  aria-current={
                    activeId === conversation.id ? "page" : undefined
                  }
                  className="min-w-0 flex-1 rounded-xl p-2.5 text-left disabled:opacity-50"
                  onClick={() => void selectConversation(conversation.id)}
                >
                  <span
                    className="block truncate text-sm"
                    title={conversation.title}
                  >
                    {conversation.title}
                  </span>
                  <span className="mt-1 block text-[11px] text-muted-foreground">
                    {formatDate(conversation.updatedAt)}
                  </span>
                </button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="mr-1 size-7 shrink-0 text-muted-foreground"
                  disabled={busy || loading}
                  aria-label={`${conversation.title} sohbetini sil`}
                  onClick={() => void removeConversation(conversation)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
          </div>
          <p className="px-2 text-[11px] leading-5 text-muted-foreground">
            Son 100 sohbet · Yalnız size özel
          </p>
        </aside>
        {historyOpen && (
          <button
            type="button"
            aria-label="Sohbet geçmişini kapat"
            className="absolute inset-0 z-10 bg-background/60 backdrop-blur-sm md:hidden"
            onClick={() => setHistoryOpen(false)}
          />
        )}
        <section
          className="flex min-h-0 min-w-0 flex-col"
          aria-label="Pivo Asistan sohbeti"
        >
          <header className="flex min-w-0 shrink-0 items-center justify-between gap-3 border-b px-4 py-2 sm:px-5">
            <div className="flex min-w-0 items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0 md:hidden"
                onClick={() => setHistoryOpen(value => !value)}
                aria-expanded={historyOpen}
                aria-controls="assistant-history"
                aria-label="Sohbetler"
              >
                <History className="size-4" />
              </Button>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold">
                  {thread?.conversation.title ?? "Pivo Asistan"}
                </h2>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Ürün ve pazarlama yardımcınız
                </p>
              </div>
            </div>
            <details className="relative shrink-0 text-xs text-muted-foreground">
              <summary className="cursor-pointer list-none rounded-full border px-3 py-1.5 hover:bg-accent">
                Kullanım
              </summary>
              <div className="absolute right-0 z-10 mt-2 w-60 rounded-xl border bg-popover p-3 text-popover-foreground shadow-md">
                <p>
                  {activeId && !thread
                    ? "—"
                    : totalTokens.toLocaleString("tr-TR")}{" "}
                  token
                </p>
                <p className="mt-1">
                  Toplam tahmini maliyet: {cost(totalCost)}
                </p>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Sohbet başına 30 soru, saatte 20 mesaj denemesi. Her yanıt en
                  fazla 3 AI çağrısı kullanır.
                </p>
              </div>
            </details>
          </header>
          <div
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:px-5"
            aria-busy={loading || sending}
          >
            <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col">
              {loading ? (
                <p
                  role="status"
                  className="flex items-center gap-2 py-6 text-sm text-muted-foreground"
                >
                  <Loader2 className="size-4 animate-spin" />
                  Sohbet yükleniyor…
                </p>
              ) : (
                <>
                  {!activeId && !thread && !sending && (
                    <div className="my-auto text-center">
                      <h3 className="text-xl font-semibold tracking-tight sm:text-2xl">
                        Bugün neyi birlikte büyütelim?
                      </h3>
                      <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-muted-foreground [@media(max-height:760px)]:hidden">
                        Ürünlerinize dayanan fikirler ve uygulanabilir pazarlama
                        planları.
                      </p>
                      <div className="mt-4 grid gap-3 text-left sm:grid-cols-2">
                        {suggestions.map((suggestion, index) => (
                          <button
                            key={suggestion}
                            type="button"
                            disabled={!configured || busy}
                            className="rounded-2xl border bg-background p-3 text-left text-sm leading-5 transition-colors hover:border-primary/40 hover:bg-accent disabled:opacity-50"
                            onClick={() => {
                              changeDraft(suggestion);
                              inputRef.current?.focus();
                            }}
                          >
                            <span className="mb-2 block text-xs font-medium text-muted-foreground [@media(max-height:760px)]:hidden">
                              {
                                [
                                  "Yeni ürünler",
                                  "Kampanya fikirleri",
                                  "SEO fırsatları",
                                  "İçerik planı",
                                ][index]
                              }
                            </span>
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="space-y-5">
                    {thread?.messages.map(message => (
                      <Message key={message.id} message={message} />
                    ))}
                    {sending && (
                      <>
                        <article className="ml-auto max-w-[90%] rounded-2xl rounded-br-md bg-muted px-4 py-2.5 sm:max-w-[80%]">
                          <p className="whitespace-pre-wrap break-words text-sm leading-6 [overflow-wrap:anywhere]">
                            {draft.trim() || "Eklediğim dosyaları incele."}
                          </p>
                        </article>
                        <div
                          role="status"
                          className="flex items-center gap-3 py-2 text-sm text-muted-foreground"
                        >
                          <span className="flex size-7 items-center justify-center rounded-full bg-primary/10">
                            <Sparkles className="size-3.5 text-primary" />
                          </span>
                          <Loader2 className="size-3.5 animate-spin" />
                          Kayıtlar inceleniyor, yanıt hazırlanıyor…
                        </div>
                      </>
                    )}
                  </div>
                </>
              )}
              <div ref={endRef} />
            </div>
          </div>
          <div className="shrink-0 px-3 pb-3 pt-2 sm:px-5">
            <div className="mx-auto w-full max-w-3xl">
              {error && (
                <div
                  role="alert"
                  className="mb-3 space-y-2 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive"
                >
                  <p>{error}</p>
                  {activeId && !thread && !loading && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void selectConversation(activeId)}
                    >
                      Sohbeti yeniden yükle
                    </Button>
                  )}
                </div>
              )}
              <form
                className="rounded-2xl border bg-background p-2.5 shadow-sm transition-shadow focus-within:ring-2 focus-within:ring-ring/20"
                onSubmit={event => {
                  event.preventDefault();
                  void send();
                }}
              >
                {!!files.length && (
                  <div className="mb-2 flex flex-wrap gap-2">
                    {files.map((f, i) => (
                      <div
                        key={i}
                        className="flex max-w-full items-center gap-1 rounded-xl border bg-muted/40 px-2 py-1 text-xs"
                      >
                        <FileText className="size-3 shrink-0" />
                        <span className="max-w-48 truncate">{f.name}</span>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`${f.name} dosyasını kaldır`}
                          onClick={() => {
                            const next = files.filter((_, j) => j !== i);
                            setFiles(next);
                            fileDrafts.current[draftKey(activeId)] = next;
                            delete retries.current[draftKey(activeId)];
                          }}
                          className="rounded p-1 hover:bg-accent"
                        >
                          <X className="size-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <label htmlFor="assistant-message" className="sr-only">
                  Pivo Asistan’a mesaj
                </label>
                <textarea
                  ref={inputRef}
                  id="assistant-message"
                  value={draft}
                  onChange={event => changeDraft(event.target.value)}
                  onKeyDown={event => {
                    if (
                      event.key === "Enter" &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      void send();
                    }
                  }}
                  disabled={
                    !configured || busy || loading || !!(activeId && !thread)
                  }
                  rows={1}
                  maxLength={4000}
                  placeholder="Bir fikir paylaşın veya ürünleriniz hakkında sorun…"
                  className="max-h-40 min-h-10 w-full resize-none border-0 bg-transparent px-2 py-2 text-sm leading-6 outline-none disabled:opacity-50"
                />
                <div className="mb-2 flex min-w-0 flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="sr-only"
                    tabIndex={-1}
                    accept=".txt,.md,.csv,.json,.pdf,.docx,.xlsx,.png,.jpg,.jpeg,.webp"
                    onChange={e => {
                      const next = [
                        ...files,
                        ...Array.from(e.target.files ?? []),
                      ];
                      e.target.value = "";
                      if (
                        next.length > 3 ||
                        next.reduce((n, f) => n + f.size, 0) > 6 * 1024 * 1024
                      ) {
                        setError(
                          "Mesaj başına en fazla 3 dosya, toplam 6 MB ekleyebilirsiniz."
                        );
                        return;
                      }
                      setFiles(next);
                      fileDrafts.current[draftKey(activeId)] = next;
                      delete retries.current[draftKey(activeId)];
                      setError("");
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 rounded-full"
                    aria-label="Dosya ekle"
                    title="Dosya ekle"
                    disabled={!configured || busy || loading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Paperclip className="size-4" />
                  </Button>
                  <select
                    aria-label="Yapay zekâ modeli"
                    value={modelId}
                    onChange={e => setModelId(e.target.value)}
                    disabled={!configured || busy}
                    className="h-8 min-w-0 max-w-full flex-1 rounded-full border bg-background px-3 text-xs sm:max-w-64"
                  >
                    {!models.length && (
                      <option value="">Anahtarı tanımlı model yok</option>
                    )}
                    {models.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                        {m.provider === "auto" || m.provider === "openai_compat" ? "" : ` · ${m.provider}`}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Yanıt uzunluğu"
                    value={responseStyle}
                    onChange={e =>
                      setResponseStyle(e.target.value as typeof responseStyle)
                    }
                    disabled={busy}
                    className="h-8 max-w-full rounded-full border bg-background px-2 text-xs"
                  >
                    <option value="short">Kısa yanıt</option>
                    <option value="standard">Standart yanıt</option>
                    <option value="detailed">Detaylı yanıt</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-3 pl-2">
                  <span className="text-[11px] text-muted-foreground">
                    {sending
                      ? "Yanıt hazırlanıyor"
                      : "Enter ile gönder · Shift + Enter ile yeni satır"}
                  </span>
                  <Button
                    type="submit"
                    size="icon"
                    className="size-9 shrink-0 rounded-full"
                    aria-label={sending ? "Yanıt hazırlanıyor" : "Gönder"}
                    disabled={
                      !configured ||
                      busy ||
                      loading ||
                      (!draft.trim() && !files.length) ||
                      !!(activeId && !thread)
                    }
                  >
                    {sending ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <ArrowUp className="size-4" />
                    )}
                  </Button>
                </div>
              </form>
              <details className="mt-2 text-xs text-muted-foreground">
                <summary className="cursor-pointer">
                  Dosya desteği ve sınırlar
                </summary>
                <p className="mt-1 leading-5">
                  TXT, MD, CSV, JSON, PDF, DOCX, XLSX, PNG, JPG ve WEBP. Mesajda
                  en fazla 3 ek; sohbet toplamı 10 ek, 6 MB ve 40.000 metin
                  karakteri. Görsel başına 2 MB, PDF başına 50 sayfa. Belgelerin
                  metni ve hücre değerleri okunur; gömülü görseller ve
                  biçimlendirme aktarılmaz. Taranmış PDF için sayfayı görsel
                  olarak ekleyin. Görseller için görsel destekli model seçin.
                  Ekler bu sohbetteki sonraki yanıtlarda da kullanılır ve
                  seçilen AI sağlayıcısına gönderilir.
                </p>
              </details>
              <p className="mt-2 text-center text-[11px] leading-4 text-muted-foreground">
                Güncel kayıtlarınıza dayanır. Öneri sunar; ürün veya ayar
                değiştirmez.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
