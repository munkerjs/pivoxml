import { describe, expect, it, vi } from "vitest";
vi.mock("bullmq", () => ({ Queue: class {} }));
vi.mock("../feeds/queue", () => ({ connection: {} }));
vi.mock("@velocity/db", () => ({ listEnabledSiteFeeds: async () => [] }));
import { dueSiteFeedModes } from "./queue";

const now = new Date("2026-10-14T12:00:00Z"); // İstanbul 15:00 (gece penceresi dışı)
const ago = (min: number) => new Date(now.getTime() - min * 60_000);
const base = { fullSyncedAt: ago(60), dirtyAt: null, generatedAt: ago(1) };

describe("site feed zamanlaması", () => {
  it("varsayılan 2 saatte bir değişenleri okur", () => {
    expect(dueSiteFeedModes({ ...base, incrementalSyncedAt: ago(100) }, now)).toEqual([]);
    expect(dueSiteFeedModes({ ...base, incrementalSyncedAt: ago(120) }, now)).toEqual(["incremental"]);
  });
  it("feed ayarındaki aralık (saatte bir / 15 dk); 15 dk altına inmez", () => {
    expect(dueSiteFeedModes({ ...base, incrementalSyncedAt: ago(59.6), refreshMinutes: 60 }, now)).toEqual(["incremental"]);
    expect(dueSiteFeedModes({ ...base, incrementalSyncedAt: ago(40), refreshMinutes: 60 }, now)).toEqual([]);
    expect(dueSiteFeedModes({ ...base, incrementalSyncedAt: ago(10), refreshMinutes: 5 }, now)).toEqual([]);
    expect(dueSiteFeedModes({ ...base, incrementalSyncedAt: ago(15), refreshMinutes: 15 }, now)).toEqual(["incremental"]);
  });
  it("hiç tam okuma yoksa önce tam okuma; ayna değiştiyse 1 dk sonra üretim", () => {
    expect(dueSiteFeedModes({ ...base, fullSyncedAt: null, incrementalSyncedAt: null }, now)).toEqual(["full"]);
    expect(dueSiteFeedModes({ ...base, incrementalSyncedAt: ago(5), dirtyAt: ago(2), generatedAt: ago(10) }, now)).toEqual(["generate"]);
  });
});
