"use client";
// v2 kit primitifleri (PivoSEO kit.tsx'ten sadeleştirilmiş, bağımlılıksız): MetricCard, Delta, Panel, Toolbar,
// SeverityBadge, EmptyHint, SegmentedControl. Renkler token'dan (ui-v2.css) — v1'de de makul görünür.
import * as React from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

export type Tone = "neutral" | "brand" | "link" | "critical" | "warning" | "notice" | "success" | "progress";
export type Severity = "critical" | "warning" | "notice" | "success";
const TONE: Record<Tone, { base: string; soft: string; fg: string }> = {
  neutral: { base: "var(--muted-foreground)", soft: "var(--secondary)", fg: "var(--foreground)" },
  brand: { base: "var(--brand)", soft: "var(--brand-soft)", fg: "var(--brand-strong)" },
  link: { base: "var(--link)", soft: "color-mix(in srgb, var(--link) 12%, transparent)", fg: "var(--link)" },
  critical: { base: "var(--sev-critical)", soft: "var(--sev-critical-soft)", fg: "var(--sev-critical-fg)" },
  warning: { base: "var(--sev-warning)", soft: "var(--sev-warning-soft)", fg: "var(--sev-warning-fg)" },
  notice: { base: "var(--sev-notice)", soft: "var(--sev-notice-soft)", fg: "var(--sev-notice-fg)" },
  success: { base: "var(--sev-success)", soft: "var(--sev-success-soft)", fg: "var(--sev-success-fg)" },
  progress: { base: "var(--progress)", soft: "var(--progress-soft)", fg: "var(--progress-fg)" },
};
export const toneColor = (tone: Tone = "neutral") => TONE[tone];
export const SEVERITY_LABEL: Record<Severity, string> = { critical: "Kritik", warning: "Uyarı", notice: "Bilgi", success: "Başarılı" };
export const fmtNum = (n: number, digits = 0) => n.toLocaleString("tr-TR", { maximumFractionDigits: digits });

/** ▲/▼ değişim rozeti (invert: düşüş iyidir). */
export function Delta({ value, suffix = "%", invert = false, digits = 1, className }: { value?: number | null; suffix?: string; invert?: boolean; digits?: number; className?: string }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const dir = value > 0 ? "up" : value < 0 ? "down" : "flat";
  const good = dir === "flat" ? null : (dir === "up") !== invert;
  const t = TONE[good === null ? "neutral" : good ? "success" : "critical"];
  const Icon = dir === "up" ? ArrowUpRight : dir === "down" ? ArrowDownRight : Minus;
  return (
    <span className={cn("inline-flex items-center gap-0.5 rounded-sm px-1 py-px text-[11px] leading-4 font-semibold tabular-nums", className)} style={{ background: t.soft, color: t.fg }}>
      <Icon className="size-3" aria-hidden="true" />{`${value > 0 ? "+" : value < 0 ? "−" : ""}${fmtNum(Math.abs(value), digits)}${suffix}`}
    </span>
  );
}

/** Metrik kartı: etiket 12px, değer 26px, isteğe bağlı değişim + açıklama; href verilirse tüm kart bağlantı. */
export function MetricCard({ label, value, unit, delta, deltaSuffix, invertDelta, hint, tone = "neutral", icon, href, loading = false, className }: {
  label: React.ReactNode; value: React.ReactNode; unit?: React.ReactNode; delta?: number | null; deltaSuffix?: string; invertDelta?: boolean;
  hint?: React.ReactNode; tone?: Tone; icon?: React.ReactNode; href?: string; loading?: boolean; className?: string;
}) {
  const body = (
    <>
      <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
        {tone !== "neutral" && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ background: TONE[tone].base }} />}
        <span className="truncate">{label}</span>
        {icon && <span className="ml-auto text-muted-foreground [&_svg]:size-3.5">{icon}</span>}
      </div>
      <div className="mt-1 flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
        {loading ? <span className="block h-7 w-16 animate-pulse rounded-sm bg-muted" /> : <span className="text-[26px] leading-8 font-bold tracking-tight text-foreground tabular-nums">{value}</span>}
        {unit && !loading && <span className="text-xs text-muted-foreground">{unit}</span>}
        {!loading && <Delta value={delta} suffix={deltaSuffix} invert={invertDelta} />}
      </div>
      {hint && <div className="mt-1 truncate text-xs text-muted-foreground">{hint}</div>}
    </>
  );
  const cls = cn("block min-w-0 rounded-lg border bg-card px-3 py-2.5 text-card-foreground",
    href && "transition-[border-color,box-shadow] duration-150 hover:border-[color-mix(in_srgb,var(--link)_45%,var(--border))] hover:shadow-xs", className);
  return href ? <Link href={href} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** Panel: beyaz yüzey, 40px başlık satırı (başlık + açıklama + sağda eylemler), padding none/sm/md. */
export function Panel({ title, description, actions, footer, children, padding = "md", className, bodyClassName, id }: {
  title?: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; footer?: React.ReactNode; children?: React.ReactNode;
  padding?: "none" | "sm" | "md"; className?: string; bodyClassName?: string; id?: string;
}) {
  const gen = React.useId();
  const hid = `${id ?? gen}-title`;
  return (
    <section id={id} aria-labelledby={title ? hid : undefined} className={cn("min-w-0 rounded-lg border bg-card text-card-foreground", className)}>
      {(title || actions) && (
        <header className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-3 py-2 sm:px-3.5">
          {title && (
            <div className="min-w-0 flex-1">
              <h2 id={hid} className="truncate text-[13px] leading-5 font-semibold text-foreground">{title}</h2>
              {description && <p className="truncate text-xs leading-4 text-muted-foreground">{description}</p>}
            </div>
          )}
          {actions && <div className="ml-auto flex flex-wrap items-center gap-1.5">{actions}</div>}
        </header>
      )}
      <div className={cn(padding === "md" && "p-3 sm:p-3.5", padding === "sm" && "p-2 sm:p-3", bodyClassName)}>{children}</div>
      {footer && <footer className="flex flex-wrap items-center gap-2 border-t bg-muted/40 px-3 py-2 text-xs text-muted-foreground sm:px-3.5">{footer}</footer>}
    </section>
  );
}

/** Sıkı filtre/eylem satırı (6px aralık). */
export function Toolbar({ bordered = false, className, ...props }: React.ComponentProps<"div"> & { bordered?: boolean }) {
  return <div data-slot="kit-toolbar" className={cn("flex min-w-0 flex-wrap items-center gap-1.5", bordered && "rounded-lg border bg-card px-2 py-1.5", className)} {...props} />;
}
export function ToolbarSpacer() { return <span aria-hidden="true" className="min-w-0 flex-1" />; }

/** Önem rozeti: renk hiçbir zaman tek başına değil — etiket/sayıyla. */
export function SeverityBadge({ severity, children, count, variant = "soft", className }: { severity: Severity; children?: React.ReactNode; count?: number; variant?: "soft" | "solid" | "dot"; className?: string }) {
  const t = TONE[severity];
  const text = children ?? SEVERITY_LABEL[severity];
  if (variant === "dot") return (
    <span data-severity={severity} className={cn("inline-flex items-center gap-1.5 text-xs whitespace-nowrap", className)}>
      <span aria-hidden="true" className="size-2 rounded-full" style={{ background: t.base }} />{text}
      {count !== undefined && <b className="font-semibold tabular-nums">{fmtNum(count)}</b>}
    </span>
  );
  return (
    <span data-severity={severity} className={cn("inline-flex h-[18px] items-center gap-1 rounded-sm px-1.5 align-middle text-[11px] leading-none font-semibold whitespace-nowrap", className)}
      style={variant === "solid" ? (severity === "warning" ? { background: t.base, color: "#1c1917" } : { background: `color-mix(in srgb, ${t.base} 84%, #000)`, color: "#fff" }) : { background: t.soft, color: t.fg }}>
      {variant === "soft" && <span aria-hidden="true" className="size-1.5 rounded-full" style={{ background: t.base }} />}
      {text}{count !== undefined && <span className="tabular-nums opacity-90">{fmtNum(count)}</span>}
    </span>
  );
}

/** Boş durum: başlık + kısa açıklama + tek eylem. */
export function EmptyHint({ icon, title, description, action, compact = false, className }: { icon?: React.ReactNode; title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; compact?: boolean; className?: string }) {
  return (
    <div className={cn(compact ? "flex flex-wrap items-center gap-3 rounded-md border border-dashed px-3 py-2.5" : "flex flex-col items-center gap-1.5 px-4 py-8 text-center", className)}>
      {icon && <span className={cn("grid shrink-0 place-items-center rounded-md bg-secondary text-muted-foreground [&_svg]:size-4", compact ? "size-7" : "mb-1 size-9")} aria-hidden="true">{icon}</span>}
      <div className={cn("min-w-0", compact && "flex-1")}>
        <h3 className="text-[13px] leading-5 font-semibold text-foreground">{title}</h3>
        {description && <p className={cn("text-xs leading-[1.5] text-muted-foreground", !compact && "mx-auto max-w-sm")}>{description}</p>}
      </div>
      {action && <div className={cn(!compact && "mt-2")}>{action}</div>}
    </div>
  );
}

/** Sekme benzeri tekli seçim (radiogroup; ok tuşları seçer). */
export function SegmentedControl<T extends string>({ value, onChange, options, size = "md", fullWidth = false, className, "aria-label": ariaLabel }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode; count?: number; icon?: React.ReactNode; disabled?: boolean }[];
  size?: "sm" | "md"; fullWidth?: boolean; className?: string; "aria-label": string;
}) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const enabled = options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const pos = enabled.indexOf(i);
    const next = enabled[(pos + (e.key === "ArrowRight" ? 1 : -1) + enabled.length) % enabled.length];
    refs.current[next]?.focus(); onChange(options[next].value);
  };
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn("inline-flex items-center gap-0.5 rounded-md border bg-secondary p-0.5", fullWidth && "flex w-full", className)}>
      {options.map((o, i) => {
        const sel = o.value === value;
        return (
          <button key={o.value} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={sel} disabled={o.disabled} tabIndex={sel ? 0 : -1}
            onClick={() => onChange(o.value)} onKeyDown={(e) => onKey(e, i)}
            className={cn("inline-flex items-center justify-center gap-1.5 rounded-[5px] font-medium whitespace-nowrap transition-colors disabled:opacity-40",
              size === "sm" ? "h-6 px-2 text-xs" : "h-7 px-2.5 text-[13px]", fullWidth && "flex-1",
              sel ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground")}>
            {o.icon}{o.label}{o.count !== undefined && <span className="text-[11px] tabular-nums text-muted-foreground">{fmtNum(o.count)}</span>}
          </button>
        );
      })}
    </div>
  );
}
