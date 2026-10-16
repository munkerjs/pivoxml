// Sayfa yüklenirken içerik iskeleti (panel loading.tsx). Kabuk (menü/üst çubuk) yerinde kalır; içerik alanı
// başlık + araç çubuğu + metrik kartları + tablo satırlarıyla anında dolar. v1 + v2 token'larıyla uyumlu.
function Bar({ className = "" }: { className?: string }) {
  return <div className={`vt-skel rounded ${className}`} />;
}
export function PageSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-4">
      <span className="sr-only">Sayfa yükleniyor…</span>
      <div className="space-y-2">
        <Bar className="h-6 w-64 max-w-[70%]" />
        <Bar className="h-3.5 w-96 max-w-[90%]" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Bar className="h-8 w-24" /><Bar className="h-8 w-24" /><Bar className="h-8 w-32" />
        <div className="flex-1" />
        <Bar className="h-8 w-56 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="space-y-2 rounded-lg border bg-card p-3">
            <Bar className="h-3 w-20" /><Bar className="h-7 w-24" /><Bar className="h-3 w-28" />
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-lg border bg-card">
        <div className="flex gap-4 border-b bg-muted/40 px-3 py-2.5">
          <Bar className="h-3 flex-[3]" /><Bar className="h-3 flex-[2]" /><Bar className="h-3 flex-1" /><Bar className="h-3 flex-1" />
        </div>
        {Array.from({ length: 8 }).map((_, r) => (
          <div key={r} className="flex items-center gap-4 border-b px-3 py-2.5 last:border-0">
            <Bar className="size-8 shrink-0 rounded-md" />
            <Bar className="h-3.5 flex-[3]" /><Bar className="h-3.5 flex-[2]" /><Bar className="h-3.5 flex-1" /><Bar className="h-3.5 flex-1" />
          </div>
        ))}
      </div>
    </div>
  );
}
