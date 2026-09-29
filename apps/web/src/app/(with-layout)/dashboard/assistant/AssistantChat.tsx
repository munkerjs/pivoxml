"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  History,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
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
      className={`min-w-0 rounded-lg border p-4 ${assistant ? "bg-card" : "bg-muted/50"}`}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5 font-medium text-foreground">
          {assistant && <Sparkles className="size-3.5 text-primary" />}
          {assistant ? "Pivo Asistan" : "Siz"}
        </span>
        <time dateTime={message.createdAt}>
          {formatDate(message.createdAt)}
        </time>
      </div>
      <p className="whitespace-pre-wrap break-words text-sm leading-6 [overflow-wrap:anywhere]">
        {message.content}
      </p>
      {assistant && (
        <div className="mt-3 space-y-2 border-t pt-3">
          {!!message.sources.length && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-muted-foreground">Kaynaklar:</span>
              {message.sources
                .filter(source => internalHref(source.href))
                .map((source, index) => (
                  <Link
                    key={`${source.href}-${index}`}
                    className="max-w-full break-words text-primary underline-offset-4 hover:underline"
                    href={source.href}
                  >
                    {source.label}
                  </Link>
                ))}
            </div>
          )}
          {message.observedAt && (
            <p className="text-xs text-muted-foreground">
              Veri gözlemi:{" "}
              <time dateTime={message.observedAt}>
                {formatDate(message.observedAt)}
              </time>
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Token: {message.inputTokens.toLocaleString("tr-TR")} girdi ·{" "}
            {message.outputTokens.toLocaleString("tr-TR")} çıktı · Tahmini
            maliyet: {cost(message.costUsd)}
          </p>
        </div>
      )}
    </article>
  );
}

export default function AssistantChat({
  initialConversations,
  configured,
}: {
  initialConversations: AssistantConversation[];
  configured: boolean;
}) {
  const [conversations, setConversations] = useState(initialConversations);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [thread, setThread] = useState<AssistantThread | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const mounted = useRef(true);
  const sequence = useRef(0);
  const actionLock = useRef(false);
  const drafts = useRef<Record<string, string>>({});
  const retries = useRef<
    Record<string, { message: string; requestId: string }>
  >({});
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const busy = sending || deleting;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      sequence.current++;
    };
  }, []);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [thread?.messages.length, sending]);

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
    const message = draft.trim();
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
    const requestId =
      previous?.message === message ? previous.requestId : crypto.randomUUID();
    retries.current[key] = { message, requestId };
    const request = ++sequence.current;
    try {
      const response = await sendAssistantMessage({
        conversationId: activeId ?? undefined,
        requestId,
        message,
      });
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
      delete retries.current[conversation.id];
      if (activeId === conversation.id) {
        sequence.current++;
        setActiveId(null);
        setThread(null);
        setDraft(drafts.current.new ?? "");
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
      <p className="text-sm text-muted-foreground">
        Ürünlerinizi birlikte değerlendirin; yeni ürün tanıtımı, kampanya, SEO
        ve dijital pazarlama için fikir ve plan geliştirin. Asistan güncel
        katalog kayıtlarını inceler; değişiklik yapmaz.
      </p>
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
      <div className="flex gap-2 md:hidden">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setHistoryOpen(value => !value)}
          aria-expanded={historyOpen}
          aria-controls="assistant-history"
        >
          <History className="size-4" />
          Sohbetler
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => void selectConversation(null)}
        >
          <Plus className="size-4" />
          Yeni sohbet
        </Button>
      </div>
      <div className="grid min-w-0 gap-4 md:grid-cols-[240px_minmax(0,1fr)]">
        <Card
          id="assistant-history"
          className={`${historyOpen ? "flex" : "hidden"} min-w-0 gap-3 p-3 md:flex`}
        >
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void selectConversation(null)}
          >
            <Plus className="size-4" />
            Yeni sohbet
          </Button>
          <h2 className="px-1 text-xs font-medium text-muted-foreground">
            Sohbet geçmişi · Son 100 sohbet
          </h2>
          <div className="max-h-64 space-y-1 overflow-y-auto md:max-h-[60vh]">
            {!conversations.length && (
              <p className="px-1 py-3 text-xs text-muted-foreground">
                İlk mesajınızla sohbet geçmişiniz oluşur.
              </p>
            )}
            {conversations.map(conversation => (
              <div
                key={conversation.id}
                className={`flex min-w-0 items-center gap-1 rounded-md ${activeId === conversation.id ? "bg-accent" : "hover:bg-muted/50"}`}
              >
                <button
                  type="button"
                  disabled={busy}
                  aria-current={
                    activeId === conversation.id ? "page" : undefined
                  }
                  className="min-w-0 flex-1 rounded-md p-2 text-left disabled:opacity-50"
                  onClick={() => void selectConversation(conversation.id)}
                >
                  <span
                    className="block truncate text-sm font-medium"
                    title={conversation.title}
                  >
                    {conversation.title}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {formatDate(conversation.updatedAt)}
                  </span>
                </button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8"
                  disabled={busy || loading}
                  aria-label={`${conversation.title} sohbetini sil`}
                  onClick={() => void removeConversation(conversation)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
          </div>
        </Card>
        <Card className="min-w-0 gap-0 overflow-hidden py-0">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b p-4">
            <h2 className="min-w-0 truncate text-sm font-semibold">
              {thread?.conversation.title ??
                (activeId ? "Sohbet" : "Yeni sohbet")}
            </h2>
            <span className="text-xs text-muted-foreground">
              {activeId && !thread ? "—" : totalTokens.toLocaleString("tr-TR")}{" "}
              token · Toplam tahmini maliyet: {cost(totalCost)}
            </span>
          </div>
          <div
            className="h-[48vh] min-h-64 space-y-4 overflow-y-auto p-4 md:h-[52vh]"
            aria-busy={loading || sending}
          >
            {loading ? (
              <p
                role="status"
                className="flex items-center gap-2 text-sm text-muted-foreground"
              >
                <Loader2 className="size-4 animate-spin" />
                Sohbet yükleniyor…
              </p>
            ) : (
              <>
                {!activeId && !thread && (
                  <div className="space-y-4 py-4">
                    <div className="space-y-2">
                      <MessageSquare className="size-7 text-primary" />
                      <h3 className="font-medium">
                        Ürünlerinizden yeni fırsatlar çıkaralım
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        Hedefinizi, marka veya kategoriyi paylaşın. Güncel
                        ürünleriniz üzerinden birlikte bir pazarlama planı
                        hazırlayalım.
                      </p>
                    </div>
                    <div className="grid gap-2">
                      {suggestions.map(suggestion => (
                        <button
                          key={suggestion}
                          type="button"
                          disabled={!configured || busy}
                          className="rounded-md border p-3 text-left text-sm hover:bg-accent disabled:opacity-50"
                          onClick={() => {
                            changeDraft(suggestion);
                            inputRef.current?.focus();
                          }}
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {thread?.messages.map(message => (
                  <Message key={message.id} message={message} />
                ))}
                {sending && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-lg border bg-muted/50 p-4 text-sm text-muted-foreground"
                  >
                    <Loader2 className="size-4 animate-spin" />
                    Kayıtlar inceleniyor…
                  </div>
                )}
              </>
            )}
            <div ref={endRef} />
          </div>
          <div className="space-y-3 border-t p-4">
            {error && (
              <div role="alert" className="space-y-2 text-sm text-destructive">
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
              className="space-y-2"
              onSubmit={event => {
                event.preventDefault();
                void send();
              }}
            >
              <label htmlFor="assistant-message" className="sr-only">
                Pivo Asistan’a mesaj
              </label>
              <textarea
                ref={inputRef}
                id="assistant-message"
                value={draft}
                onChange={event => changeDraft(event.target.value)}
                disabled={
                  !configured || busy || loading || !!(activeId && !thread)
                }
                rows={3}
                maxLength={4000}
                placeholder="Örneğin: Yeni ürünlerimi hangi kampanyayla tanıtabilirim?"
                className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50"
              />
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  Yanıtlar kayıtların gözlem anına dayanır.
                </p>
                <Button
                  type="submit"
                  disabled={
                    !configured ||
                    busy ||
                    loading ||
                    !draft.trim() ||
                    !!(activeId && !thread)
                  }
                >
                  <Send className="size-4" />
                  {sending ? "İnceleniyor…" : "Gönder"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Sohbet başına en fazla 30 soru sorabilirsiniz; ardından yeni
                sohbet başlatın. Kullanıcı başına saatte en fazla 20 mesaj
                denemesi yapılabilir.
              </p>
            </form>
          </div>
        </Card>
      </div>
    </div>
  );
}
