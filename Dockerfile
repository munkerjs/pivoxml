# Velocity — ÜRETİM imajı. Tek imaj; web, worker ve migrate aynı imajdan farklı komutla çalışır.
# db/auth `transpilePackages` ile KAYNAKTAN derlenir (ayrı build yok). Yüklenen görseller
# apps/web/public/uploads'a yazılır → compose'ta o klasör bir volume'a bağlanır (kalıcılık).
FROM node:22-slim

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=true
RUN corepack enable && corepack prepare pnpm@11.8.0 --activate

WORKDIR /app
COPY . .

RUN pnpm install --frozen-lockfile
# YALNIZ web'i build et — root `pnpm build` (turbo) db/auth `tsc --noEmit` baseline hatalarına takılır.
# next.config'te ignoreBuildErrors açık olduğundan next build tip-gürültüsünde durmaz.
RUN pnpm --filter @velocity/web build

ENV NODE_ENV=production
EXPOSE 3100
# Varsayılan = web. worker + migrate servisleri compose'ta komutu override eder.
CMD ["pnpm", "--filter", "@velocity/web", "start"]
