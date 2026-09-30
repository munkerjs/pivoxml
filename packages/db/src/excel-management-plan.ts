/** Dosya anından sonraki satışlar yeni dosya onayında tekrar satışa açılmaz. */
export function excelSnapshotBaseline(
  consumed: number,
  postSnapshotConsumed: number,
) {
  return Math.max(0, consumed - postSnapshotConsumed);
}
export function planExcelDebit(input: {
  consumed: number;
  baselineConsumed: number;
  quantity: number;
  accounted: number;
  orderDate: Date | null;
  snapshotAt: Date;
}) {
  const delta = Math.max(0, input.quantity - input.accounted);
  return {
    delta,
    consumed: input.consumed + delta,
    baselineConsumed:
      input.baselineConsumed +
      (input.orderDate && input.orderDate <= input.snapshotAt ? delta : 0),
  };
}
export function excelOrderInWindow(
  date: Date | null,
  offer: { startedAt: Date; endedAt: Date | null },
) {
  return (
    !!date &&
    date >= offer.startedAt &&
    (!offer.endedAt || date <= offer.endedAt)
  );
}
export function validateExcelSelection(
  rows: { rowId: string; mscId: string; action: string }[],
  decisions: { rowId: string; selected: boolean }[],
  fullSnapshot: boolean,
) {
  const selected = decisions.filter((d) => d.selected);
  const seenRows = new Set<string>();
  const seenProducts = new Set<string>();
  for (const d of selected) {
    const row = rows.find((r) => r.rowId === d.rowId);
    if (!row) throw new Error("Önizleme satırı bulunamadı.");
    if (seenRows.has(row.rowId) || seenProducts.has(row.mscId))
      throw new Error("Aynı ürün birden fazla onay satırında olamaz.");
    seenRows.add(row.rowId);
    seenProducts.add(row.mscId);
  }
  if (
    rows.some((r) => r.action === "stop" && !seenRows.has(r.rowId))
  )
    throw new Error(fullSnapshot ? "Tam liste onayında kaldırılacak tüm satırları da seçin." : "Kurala göre durdurulacak tüm satırları da seçin.");
}
