import type React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

interface PageHeaderProps {
  title: string;
  /** Başlığın yanında gösterilecek ek öğe (ör. bilgi/özellik ipucu). */
  titleExtra?: React.ReactNode;
  parent?: string;
  parentHref?: string;
}

export default function PageHeader({ title, titleExtra, parent, parentHref = "/dashboard" }: PageHeaderProps) {
  return (
    <div className="mb-4 flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <h2 className="text-xl font-bold tracking-tight">{title}</h2>
        {titleExtra}
      </div>
      {parent && (
        <div className="flex items-center gap-1 text-sm text-muted-foreground">
          <Link href={parentHref} className="hover:text-foreground">{parent}</Link>
          <ChevronRight className="size-3.5" />
          <span>{title}</span>
        </div>
      )}
    </div>
  );
}
