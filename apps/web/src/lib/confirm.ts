import Swal from "sweetalert2";

export async function confirmDialog(opts: {
  title?: string;
  text?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}): Promise<boolean> {
  const res = await Swal.fire({
    title: opts.title ?? "Emin misiniz?",
    text: opts.text,
    icon: opts.danger ? "warning" : "question",
    showCancelButton: true,
    confirmButtonText: opts.confirmText ?? "Evet",
    cancelButtonText: opts.cancelText ?? "Vazgeç",
    confirmButtonColor: opts.danger ? "#dc2626" : "#0f172a",
    cancelButtonColor: "#64748b",
    reverseButtons: true,
  });
  return res.isConfirmed;
}

/** Üç seçenekli soru (onay / ikinci seçenek / vazgeç). Ör. "Yalnız boşları doldur" · "Hepsinin üzerine yaz" · "Vazgeç". */
export async function choiceDialog(opts: {
  title?: string;
  text?: string;
  confirmText: string;
  denyText: string;
  cancelText?: string;
}): Promise<"confirm" | "deny" | "cancel"> {
  const res = await Swal.fire({
    title: opts.title ?? "Emin misiniz?",
    text: opts.text,
    icon: "question",
    showCancelButton: true,
    showDenyButton: true,
    confirmButtonText: opts.confirmText,
    denyButtonText: opts.denyText,
    cancelButtonText: opts.cancelText ?? "Vazgeç",
    confirmButtonColor: "#0f172a",
    denyButtonColor: "#b45309",
    cancelButtonColor: "#64748b",
    reverseButtons: true,
  });
  return res.isConfirmed ? "confirm" : res.isDenied ? "deny" : "cancel";
}
