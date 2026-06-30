export const MODULES = [
  { key: "suppliers", label: "Tedarikçiler" },
  { key: "imports", label: "İçe Aktarma" },
  { key: "rules", label: "Kurallar" },
  { key: "matching", label: "Eşleştirme" },
  { key: "products", label: "Ürünler" },
  { key: "channels", label: "Kanallar" },
  { key: "manual_trigger", label: "Manuel Tetikle" },
] as const;

export const LIMITS = [
  { key: "maxSuppliers", label: "Maks. Tedarikçi" },
  { key: "maxProducts", label: "Maks. Ürün" },
  { key: "maxChannels", label: "Maks. Kanal" },
  { key: "maxImportsPerDay", label: "Günlük Maks. İçe Aktarma" },
  { key: "maxUsers", label: "Maks. Kullanıcı" },
] as const;

export type ModuleKey = (typeof MODULES)[number]["key"];
export type LimitKey = (typeof LIMITS)[number]["key"];
export type PackageLimits = Partial<Record<LimitKey, number | null>>;
