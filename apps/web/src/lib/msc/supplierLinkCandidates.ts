export interface SupplierLinkCandidate {
  id: string;
  linkedMscId?: string | null;
}

export function freezeBulkSupplierLinkSelection(ids: string[]): string[] {
  return [...new Set(ids)];
}

export function partitionSupplierLinkCandidates<T extends SupplierLinkCandidate>(hits: T[]) {
  return {
    directlyLinkable: hits.filter((hit) => !hit.linkedMscId),
    needsResolution: hits.filter((hit) => Boolean(hit.linkedMscId)),
  };
}
