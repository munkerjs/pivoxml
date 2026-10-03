export interface SupplierLinkCandidate {
  id: string;
  linkedMscId?: string | null;
}

export function freezeBulkSupplierLinkSelection(ids: string[]): string[] {
  return [...new Set(ids)];
}

export interface DuplicateCardIdentity {
  sku: string | null;
  name: string;
  barcode: string | null;
}

/** Hızlı birleştirme için SKU ve adın ikisi de dolu/eşleşir olmalı; barkod varsa iki kartta da aynı olmalı. */
export function isExactDuplicateCard(left: DuplicateCardIdentity, right: DuplicateCardIdentity): boolean {
  const normalize = (value: string | null | undefined) => value?.trim().toLocaleLowerCase("tr-TR") ?? "";
  const leftSku = normalize(left.sku);
  const rightSku = normalize(right.sku);
  const leftName = normalize(left.name);
  const rightName = normalize(right.name);
  if (!leftSku || leftSku !== rightSku || !leftName || leftName !== rightName) return false;

  const leftBarcode = normalize(left.barcode);
  const rightBarcode = normalize(right.barcode);
  return leftBarcode === rightBarcode;
}

export function partitionSupplierLinkCandidates<T extends SupplierLinkCandidate>(hits: T[]) {
  return {
    directlyLinkable: hits.filter((hit) => !hit.linkedMscId),
    needsResolution: hits.filter((hit) => Boolean(hit.linkedMscId)),
  };
}
