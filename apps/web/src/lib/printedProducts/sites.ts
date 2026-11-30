// Kaynak site adları (saf, cheerio'suz — istemci bileşeni bunu import eder).
export type PrintSite = "makerworld" | "printables" | "thingiverse" | "cults3d" | "myminifactory" | "other";
export const PRINT_SITE_LABEL: Record<PrintSite, string> = {
  makerworld: "MakerWorld", printables: "Printables", thingiverse: "Thingiverse", cults3d: "Cults3D", myminifactory: "MyMiniFactory", other: "Diğer site",
};


/** Popup altındaki "platforma git" düğmeleri: ana sayfa + logo (sitenin kendi favicon'u; ilk yüklemede tarayıcı çeker). */
export const PRINT_PLATFORMS: { site: Exclude<PrintSite, "other">; url: string; icon: string }[] = [
  { site: "makerworld", url: "https://makerworld.com/", icon: "https://makerworld.com/favicon.ico" },
  { site: "printables", url: "https://www.printables.com/", icon: "https://www.printables.com/favicon.ico" },
  { site: "thingiverse", url: "https://www.thingiverse.com/", icon: "https://www.thingiverse.com/favicon.ico" },
  { site: "cults3d", url: "https://cults3d.com/", icon: "https://cults3d.com/favicon.ico" },
  { site: "myminifactory", url: "https://www.myminifactory.com/", icon: "https://www.myminifactory.com/favicon.ico" },
];
