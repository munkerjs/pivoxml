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
