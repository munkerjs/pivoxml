"use client";
import React from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";

/**
 * Ürün detayında sağ üst köşedeki işlemler menüsü. İleride buraya
 * (kanallara gönder, eşleştir, düzenle vb.) eklenecek — şimdilik yer hazır.
 */
export function ProductActions() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm"><MoreHorizontal className="size-4" /> İşlemler</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem disabled>Yakında…</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
