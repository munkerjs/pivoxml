"use client";

import { useEffect, useRef, useState } from "react";
import type { PricingRuleRow } from "@velocity/db";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { applyPricingRuleSiteSplit } from "./actions";

function decimal(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^[+-]?\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const number = Number(normalized);
  return Number.isFinite(number) && Math.abs(number) <= 9999999999.99
    ? number
    : null;
}

const effect = (type: string, value: string) =>
  `${type === "percent" ? "%" : "₺"}${value}`;

export function PricingRuleSiteSplitDialog({
  rules,
  channels,
  onClose,
  onApplied,
}: {
  rules: PricingRuleRow[];
  channels: { id: string; name: string }[];
  onClose: () => void;
  onApplied: () => void;
}) {
  const commonChannels = channels.filter(channel =>
    rules.every(rule => rule.channelIds.includes(channel.id))
  );
  const [channelId, setChannelId] = useState(
    commonChannels.length === 1 ? commonChannels[0].id : ""
  );
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(rules.map(rule => [rule.id, rule.effectValue]))
  );
  const [increment, setIncrement] = useState("2");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef<HTMLSelectElement>(null);
  const closeState = useRef({ busy, onClose });
  closeState.current = { busy, onClose };

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    channelRef.current?.focus();
    const focusable = () =>
      Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]'
        ) ?? []
      ).filter(element => element.getClientRects().length > 0);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (!closeState.current.busy) closeState.current.onClose();
      }
      if (event.key !== "Tab") return;
      const elements = focusable();
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (!first) {
        event.preventDefault();
        dialogRef.current?.focus();
      } else if (
        event.shiftKey &&
        (document.activeElement === first ||
          !elements.includes(document.activeElement as HTMLElement))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last ||
          !elements.includes(document.activeElement as HTMLElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    const handleFocus = (event: FocusEvent) => {
      if (
        event.target instanceof Node &&
        !dialogRef.current?.contains(event.target)
      ) {
        (focusable()[0] ?? dialogRef.current)?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);
    document.addEventListener("focusin", handleFocus);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      document.removeEventListener("focusin", handleFocus);
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);
  const target = channels.find(channel => channel.id === channelId);
  const compatible =
    rules.length > 0 &&
    rules.length <= 200 &&
    commonChannels.some(channel => channel.id === channelId);
  const invalidRows = rules.filter(rule => {
    const value = decimal(values[rule.id]);
    return value === null || (rule.effectType === "percent" && value < -100);
  });
  const splitCount = rules.filter(rule => rule.channelIds.length > 1).length;
  const percentCount = rules.filter(
    rule => rule.effectType === "percent"
  ).length;
  const incrementNumber = decimal(increment);
  const name = (id: string) =>
    channels.find(channel => channel.id === id)?.name ?? "Bilinmeyen site";

  const addIncrement = () => {
    if (incrementNumber === null) return;
    const next = { ...values };
    for (const rule of rules) {
      if (rule.effectType !== "percent") continue;
      const current = decimal(values[rule.id]);
      if (current === null) {
        setError(
          "Toplu artırmadan önce yüzde kurallarındaki geçersiz değerleri düzeltin."
        );
        return;
      }
      // İki ondalıklı değerleri kuruş/yüzde puanın yüzde biri ölçeğinde topla.
      const value =
        (Math.round(current * 100) + Math.round(incrementNumber * 100)) / 100;
      if (value < -100 || Math.abs(value) > 9999999999.99) {
        setError("Artış sonucu izin verilen değer aralığını aşıyor.");
        return;
      }
      next[rule.id] = value.toFixed(2);
    }
    setValues(next);
    setError("");
  };

  const submit = async () => {
    if (!compatible || invalidRows.length > 0 || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await applyPricingRuleSiteSplit({
        channelId,
        rules: rules.map(rule => ({
          id: rule.id,
          expectedUpdatedAt: new Date(rule.updatedAt).toISOString(),
          effectValue: decimal(values[rule.id])!.toFixed(2),
        })),
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(
        `${result.changed} kural işlendi, ${result.created} siteye özel kural oluşturuldu.${result.queued ? " Yayındaki fiyatlar arka planda güncelleniyor." : ""}`
      );
      onApplied();
    } catch {
      setError(
        "İşlem sonucu doğrulanamadı. Taslağınız korunuyor; yeniden denemeden önce güncel kuralları kontrol edin."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      className="max-w-6xl"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="site-split-title"
        aria-busy={busy}
        className="space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="site-split-title" className="font-semibold">
            Siteye ayır ve toplu düzenle
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={busy}
            onClick={onClose}
            aria-label="Pencereyi kapat"
          >
            <X className="size-4" />
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          {rules.length} kural seçildi. Ortak bir hedef site seçin ve yeni
          değerleri gözden geçirin. Değişiklikleri uygulayana kadar taslak
          kaydedilmez ve sitelere istek gönderilmez.
        </p>
        <div className="space-y-1.5">
          <Label htmlFor="split-channel">Hedef site</Label>
          <select
            ref={channelRef}
            id="split-channel"
            value={channelId}
            disabled={busy}
            onChange={event => setChannelId(event.target.value)}
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            aria-describedby="split-channel-help"
          >
            <option value="">Site seçin</option>
            {channels.map(channel => (
              <option
                key={channel.id}
                value={channel.id}
                disabled={
                  !commonChannels.some(common => common.id === channel.id)
                }
              >
                {channel.name}
                {commonChannels.some(common => common.id === channel.id)
                  ? ""
                  : " — tüm seçili kurallarda yok"}
              </option>
            ))}
          </select>
          <p id="split-channel-help" className="text-xs text-muted-foreground">
            Yalnızca tüm seçili kuralların kapsamında bulunan siteler
            seçilebilir. “Tüm siteler” kapsamındaki kurallar bu işleme uygun
            değildir.
          </p>
          {commonChannels.length === 0 && (
            <p role="alert" className="text-sm text-destructive">
              Seçili kuralların ortak sitesi yok. Pencereyi kapatıp seçiminizi
              daraltın.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-2 rounded-md border p-3">
          <div className="space-y-1.5">
            <Label htmlFor="split-increment">Yüzde puan artışı</Label>
            <Input
              id="split-increment"
              className="w-40"
              inputMode="decimal"
              value={increment}
              disabled={busy || percentCount === 0}
              onChange={event => setIncrement(event.target.value)}
            />
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={
              busy ||
              percentCount === 0 ||
              incrementNumber === null ||
              incrementNumber < 0
            }
            onClick={addIncrement}
          >
            Yüzde kurallarına ekle ({percentCount})
          </Button>
          <p className="basis-full text-xs text-muted-foreground">
            Örnek: %3 + 2 yüzde puan = %5. Her tıklama mevcut taslağa ekler.
            Sabit tutarları aşağıdan ayrı ayrı düzenleyebilirsiniz.
          </p>
        </div>
        <div className="max-h-[45vh] overflow-auto rounded-md border">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="sticky top-0 z-10 bg-popover">
              <tr>
                {[
                  "Kural",
                  "Mevcut kapsam",
                  "Önce",
                  "Hedef sitede yeni değer",
                  "İşlem sonrası kapsam",
                ].map(label => (
                  <th key={label} scope="col" className="px-3 py-2 font-medium">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rules.map(rule => {
                const invalid = invalidRows.some(row => row.id === rule.id);
                return (
                  <tr key={rule.id} className="border-t align-top">
                    <th scope="row" className="px-3 py-3 font-medium">
                      {rule.name}
                      <span className="block text-xs font-normal text-muted-foreground">
                        {rule.isActive ? "Aktif" : "Pasif"} · Öncelik{" "}
                        {rule.priority}
                      </span>
                    </th>
                    <td className="px-3 py-3">
                      {rule.channelIds.length
                        ? rule.channelIds.map(name).join(", ")
                        : "Tüm siteler"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      {effect(rule.effectType, rule.effectValue)}
                    </td>
                    <td className="px-3 py-2">
                      <Label
                        htmlFor={`split-value-${rule.id}`}
                        className="sr-only"
                      >
                        {rule.name} yeni{" "}
                        {rule.effectType === "percent"
                          ? "yüzde"
                          : "sabit tutar"}{" "}
                        değeri
                      </Label>
                      <div className="flex items-center gap-2">
                        <span aria-hidden="true">
                          {rule.effectType === "percent" ? "%" : "₺"}
                        </span>
                        <Input
                          id={`split-value-${rule.id}`}
                          className="w-32"
                          inputMode="decimal"
                          value={values[rule.id]}
                          disabled={busy}
                          aria-invalid={invalid}
                          aria-describedby={
                            invalid ? "split-validation" : undefined
                          }
                          onChange={event =>
                            setValues(current => ({
                              ...current,
                              [rule.id]: event.target.value,
                            }))
                          }
                        />
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      {!target ? (
                        "Hedef site seçin"
                      ) : rule.channelIds.length > 1 ? (
                        <>
                          <span className="block">
                            Yeni kural: {target.name}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            Kaynak kural:{" "}
                            {rule.channelIds
                              .filter(id => id !== channelId)
                              .map(name)
                              .join(", ")}{" "}
                            · {effect(rule.effectType, rule.effectValue)}
                          </span>
                        </>
                      ) : (
                        `Mevcut kural güncellenir: ${target.name}`
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {invalidRows.length > 0 && (
          <p
            id="split-validation"
            role="alert"
            className="text-sm text-destructive"
          >
            {invalidRows.length} kuralda geçersiz değer var. En fazla iki
            ondalık basamak ve ±9.999.999.999,99 aralığında sayı girin. Yüzde
            değeri -100’den küçük olamaz.
          </p>
        )}
        <div className="rounded-md bg-muted/40 p-3 text-sm">
          <strong>{target?.name ?? "Seçilecek hedef site"}</strong> için{" "}
          {splitCount} ortak kural ayrılacak, {rules.length - splitCount} tek
          site kuralı yerinde güncellenecek. Diğer sitelerin değerleri
          korunacak. Koşullar, öncelik ve aktif/pasif durumu aynı kalacak.
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onClose}
          >
            Vazgeç
          </Button>
          <Button
            type="button"
            disabled={busy || !compatible || invalidRows.length > 0}
            onClick={submit}
          >
            {busy && <Loader2 className="size-4 animate-spin" />}Değişiklikleri
            uygula
          </Button>
        </div>
      </div>
    </Modal>
  );
}
