import { describe, it, expect } from "vitest";
import { normalizeMscVideos, parseYouTube, siteVideosMeta, sniffVideoMime, videosHash, VIDEO_MAX } from "./videos";

const F = "/uploads/videos/v-0123456789abcdef0123456789abcdef.mp4";

describe("parseYouTube", () => {
  it("bilinen bağlantı biçimlerinden kimliği çıkarır", () => {
    for (const u of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
      "https://youtu.be/dQw4w9WgXcQ?si=abc",
      "youtube.com/shorts/dQw4w9WgXcQ",
      "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
      "https://www.youtube.com/live/dQw4w9WgXcQ?feature=share",
      "dQw4w9WgXcQ",
    ]) expect(parseYouTube(u), u).toBe("dQw4w9WgXcQ");
  });
  it("YouTube olmayan ya da bozuk bağlantıyı reddeder", () => {
    for (const u of ["https://vimeo.com/12345", "https://evil.com/watch?v=dQw4w9WgXcQ", "https://youtu.be/kisa", "", "javascript:alert(1)", "https://youtube.com/watch?v=dQw4w9WgXcQ<script>"])
      expect(parseYouTube(u), u).toBeNull();
  });
});

describe("normalizeMscVideos", () => {
  it("geçerlileri korur, bozukları ve tekrarları atar", () => {
    const r = normalizeMscVideos([
      { kind: "youtube", id: "https://youtu.be/dQw4w9WgXcQ", title: "  Kurulum   videosu " },
      { kind: "youtube", id: "dQw4w9WgXcQ" }, // tekrar
      { kind: "file", url: F, name: "tanitim.mp4", size: 1234.4, mime: "text/html" },
      { kind: "file", url: "/uploads/../etc/passwd" },
      { kind: "file", url: "https://baska.site/v.mp4" },
      { kind: "vimeo", id: "1" },
      null, "x",
    ]);
    expect(r).toEqual([
      { kind: "youtube", id: "dQw4w9WgXcQ", title: "Kurulum videosu" },
      { kind: "file", url: F, mime: "video/mp4", name: "tanitim.mp4", size: 1234 },
    ]);
  });
  it("en fazla VIDEO_MAX video", () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ kind: "youtube", id: `abcdefghij${String.fromCharCode(65 + i)}` }));
    expect(normalizeMscVideos(many)).toHaveLength(VIDEO_MAX);
  });
  it("dizi değilse boş", () => { expect(normalizeMscVideos({})).toEqual([]); });
});

describe("videosHash", () => {
  it("boş liste boş özet; sıra ve başlık değişimi özeti değiştirir", () => {
    const a = normalizeMscVideos([{ kind: "youtube", id: "dQw4w9WgXcQ" }, { kind: "file", url: F }]);
    expect(videosHash([])).toBe("");
    expect(videosHash(a)).toBe(videosHash(normalizeMscVideos([{ kind: "youtube", id: "dQw4w9WgXcQ" }, { kind: "file", url: F }])));
    expect(videosHash(a)).not.toBe(videosHash([a[1], a[0]]));
    expect(videosHash(a)).not.toBe(videosHash([{ ...a[0], title: "x" }, a[1]]));
  });
});

describe("siteVideosMeta + sniffVideoMime", () => {
  it("site meta'sı yalnız beklenen alanları taşır", () => {
    expect(JSON.parse(siteVideosMeta([{ type: "youtube", id: "dQw4w9WgXcQ" }, { type: "file", url: "https://site/v.mp4", mime: "video/mp4", title: "T" }])))
      .toEqual([{ type: "youtube", id: "dQw4w9WgXcQ" }, { type: "file", url: "https://site/v.mp4", mime: "video/mp4", title: "T" }]);
    expect(siteVideosMeta([])).toBe("[]");
  });
  it("dosya imzası: mp4 ftyp, webm EBML; diğerleri null", () => {
    expect(sniffVideoMime(new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]))).toBe("video/mp4");
    expect(sniffVideoMime(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2]))).toBe("video/webm");
    expect(sniffVideoMime(new TextEncoder().encode("<html><body>"))).toBeNull();
  });
});
