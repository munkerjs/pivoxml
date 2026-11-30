// Kaynak site adları (saf, cheerio'suz — istemci bileşeni bunu import eder).
export type PrintSite = "makerworld" | "printables" | "thingiverse" | "cults3d" | "myminifactory" | "other";
export const PRINT_SITE_LABEL: Record<PrintSite, string> = {
  makerworld: "MakerWorld", printables: "Printables", thingiverse: "Thingiverse", cults3d: "Cults3D", myminifactory: "MyMiniFactory", other: "Diğer site",
};

