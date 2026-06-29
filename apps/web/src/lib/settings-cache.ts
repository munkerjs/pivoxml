import { cache } from "react";
import { getPlatformSettings } from "@velocity/db";

/** Tek render içinde platform ayarlarını tek DB sorgusuyla paylaşır (layout + sayfalar). */
export const getCachedSettings = cache(() => getPlatformSettings());
