// Blog Otopilotu — SAF kurallar (istemci de import eder): hangi günler yazı çıkar, ayar doğrulama.
// Haftalık üst sınır 7: Google seri/otomatik içerik yönergesi gereği site başına düşük ve düzenli hız (bkz. Sıralama Takibi uyarısı).

export const BLOG_AUTOPILOT_MAX_PER_WEEK = 7;
export const BLOG_AUTOPILOT_START_HOUR = 9; // İstanbul saatiyle bu saatten önce yazı üretilmez
export const BLOG_LENGTHS = ["kisa", "normal", "uzun"] as const;

/** Haftada n yazı → ISO hafta günleri (1 = Pazartesi … 7 = Pazar), haftaya yayılmış. */
export function postingWeekdays(n: number): number[] {
  const k = Math.max(1, Math.min(BLOG_AUTOPILOT_MAX_PER_WEEK, Math.round(n)));
  const table: Record<number, number[]> = { 1: [2], 2: [2, 5], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6], 7: [1, 2, 3, 4, 5, 6, 7] };
  return table[k];
}

/** YYYY-MM-DD → ISO hafta günü (takvim günü; saat dilimi yok). */
export function isoWeekday(day: string): number {
  const d = new Date(`${day}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

export const istanbulHour = (now: Date) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", hour: "2-digit", hour12: false }).format(now)) % 24;

/** Bugün yazı günü mü ve saat geldi mi (son çalışma günü kontrolü SQL'de). */
export function blogAutopilotDueToday(postsPerWeek: number, today: string, now: Date): boolean {
  return postingWeekdays(postsPerWeek).includes(isoWeekday(today)) && istanbulHour(now) >= BLOG_AUTOPILOT_START_HOUR;
}

export interface BlogAutopilotInput { enabled: boolean; postsPerWeek: number; targetStatus: "draft" | "publish"; lengthKey: (typeof BLOG_LENGTHS)[number]; categoryIds: number[] }

export function normalizeBlogAutopilotInput(x: unknown): BlogAutopilotInput {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const n = Math.round(Number(o.postsPerWeek));
  if (!Number.isFinite(n) || n < 1 || n > BLOG_AUTOPILOT_MAX_PER_WEEK) throw new Error(`Haftalık yazı sayısı 1–${BLOG_AUTOPILOT_MAX_PER_WEEK} arasında olmalı.`);
  const len = BLOG_LENGTHS.includes(o.lengthKey as never) ? (o.lengthKey as BlogAutopilotInput["lengthKey"]) : "normal";
  const cats = Array.isArray(o.categoryIds) ? [...new Set(o.categoryIds.map(Number).filter((v) => Number.isInteger(v) && v > 0))].slice(0, 5) : [];
  return { enabled: o.enabled === true, postsPerWeek: n, targetStatus: o.targetStatus === "publish" ? "publish" : "draft", lengthKey: len, categoryIds: cats };
}

export const WEEKDAY_TR = ["", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
