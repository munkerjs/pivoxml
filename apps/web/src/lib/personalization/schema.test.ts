import { describe, it, expect } from "vitest";
import { normalizePersonalization, personalizationMeta, parseWooPersonalization, pzSlug } from "./schema";

describe("kişiselleştirme ayarı", () => {
  it("alanları temizler, kimlik üretir, tekil yapar", () => {
    const p = normalizePersonalization({ fields: [
      { type: "text", label: "Kalemlikte yazacak isim", required: true, maxLength: 999 },
      { type: "text", label: "Kalemlikte yazacak isim" },
      { type: "bogus", label: "x" },
      { type: "select", label: "Yazı tipi", options: [{ label: "El yazısı", price: "15,5" }, { label: "" }, { label: "El yazısı" }] },
      { type: "select", label: "Boş liste", options: [] },
      { type: "color", label: "Renk", options: [{ label: "Kırmızı", hex: "#FF0000" }, { label: "Mavi", hex: "mavi" }] },
      { type: "checkbox", label: "Hediye paketi", price: 25, required: true },
      { type: "image", label: "Fotoğraf", accept: ["png", ".JPG", "exe", "pdf"], maxMb: 500 },
      { type: "file", label: "Logo", accept: [] },
    ] });
    expect(p).not.toBeNull();
    const f = p!.fields;
    expect(f.map((x) => x.id)).toEqual(["kalemlikte_yazacak_isim", "kalemlikte_yazacak_is_2", "yazi_tipi", "renk", "hediye_paketi", "fotograf", "logo"]);
    expect(f[0].maxLength).toBe(200);
    expect(f[0].required).toBe(true);
    expect(f[1].maxLength).toBe(40);
    expect(f[2].options).toEqual([{ label: "El yazısı", price: 15.5 }]);
    expect(f[3].options?.map((o) => o.hex)).toEqual(["#ff0000", "#cccccc"]);
    expect(f[4]).toMatchObject({ required: false, price: 25 });
    expect(f[5]).toMatchObject({ accept: ["png", "jpg"], maxMb: 50 });
    expect(f[6].accept).toEqual(["pdf", "jpg", "jpeg", "png"]);
  });
  it("alan yoksa null, meta boş", () => {
    expect(normalizePersonalization({ fields: [] })).toBeNull();
    expect(personalizationMeta(null)).toBe("");
    const p = normalizePersonalization({ enabled: false, fields: [{ type: "text", label: "İsim" }] });
    expect(personalizationMeta(p)).toBe("");
    expect(JSON.parse(personalizationMeta({ ...p!, enabled: true })).fields[0].id).toBe("isim");
  });
  it("etikette HTML/kontrol karakteri kalmaz", () => {
    const p = normalizePersonalization({ fields: [{ type: "text", label: "<script>İsim</script>" }] });
    expect(p!.fields[0].label).not.toMatch(/[<>]/);
    expect(pzSlug("Şöyle Güzel İsim!")).toBe("soyle_guzel_isim");
  });
  it("sipariş kalemi meta'sını okur, https olmayan bağlantıyı atar", () => {
    const line = { meta_data: [{ key: "İsim", value: "Ayşe" }, { key: "_vst_pz", value: JSON.stringify([
      { id: "isim", label: "İsim", type: "text", value: "Ayşe" },
      { id: "foto", label: "Fotoğraf", type: "image", value: "a.png", url: "https://site.com/wp-content/uploads/vst-personalization/x.png" },
      { id: "kotu", label: "Kötü", type: "file", value: "", url: "javascript:alert(1)" },
    ]) }] };
    const v = parseWooPersonalization(line);
    expect(v).toHaveLength(2);
    expect(v[1].url).toMatch(/^https:/);
    expect(parseWooPersonalization({ meta_data: [{ key: "_vst_pz", value: "{bozuk" }] })).toEqual([]);
  });
});

describe("Woo meta gönderimi", () => {
  it("ayarsız kartta meta yok, kaldırmada boş değer", async () => {
    const { personalizationMetaFor } = await import("./schema");
    expect(personalizationMetaFor({ personalization: null }, [])).toEqual([]);
    expect(personalizationMetaFor({ personalization: null }, ["personalization"])).toEqual([{ key: "_vst_personalization", value: "" }]);
    const m = personalizationMetaFor({ personalization: { enabled: true, fields: [{ type: "text", label: "İsim" }] } });
    expect(JSON.parse(m[0].value).fields[0].id).toBe("isim");
  });
});
