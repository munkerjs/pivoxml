import { HelpCircle } from "lucide-react";

/** Etiket yanına konan (?) ikon; üzerine gelince açıklama balonu gösterir (CSS, bağımlılıksız). */
export function InfoTip({ text }: { text: string }) {
  return (
    <span className="group relative ml-1 inline-flex align-middle">
      <HelpCircle className="size-3.5 cursor-help text-muted-foreground" />
      <span className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-1 hidden w-56 -translate-x-1/2 rounded-md border bg-popover px-2 py-1.5 text-xs font-normal leading-snug text-popover-foreground shadow-md group-hover:block">
        {text}
      </span>
    </span>
  );
}
