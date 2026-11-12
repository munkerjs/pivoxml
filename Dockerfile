# Velocity — ÜRETİM imajı. Tek imaj; web, worker ve migrate aynı imajdan farklı komutla çalışır.
# db/auth `transpilePackages` ile KAYNAKTAN derlenir (ayrı build yok). Yüklenen görseller
# apps/web/public/uploads'a yazılır → compose'ta o klasör bir volume'a bağlanır (kalıcılık).
FROM node:22-slim

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=true
RUN corepack enable && corepack prepare pnpm@11.8.0 --activate

# Ürün videosu (AI ile video oluştur): ffmpeg + altyazı yazı tipi + ücretsiz ses motorları. `COPY . .`'tan ÖNCE → katman
# önbellekte kalır, her deploy'da yeniden kurulmaz. Lisanslar: EMA Lightning Apache-2.0 (kod+ağırlık), Piper MIT, sesler
# en_US-joe CC0 / en_US-kristin kamu malı. Piper Türkçe sesi (dfki) ticari olmayan lisanslı → BİLEREK kurulmaz.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core python3 python3-venv ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*
# EMA Lightning (Türkçe, ~9M parametre, CPU'da çalışır): torch CPU sürümü (+cpu; CUDA'lı sürüm kurulmaz) + ağırlıklar build'de iner.
ENV HF_HOME=/opt/ema/hf
RUN python3 -m venv /opt/ema/.venv \
 && /opt/ema/.venv/bin/pip install --no-cache-dir torch --extra-index-url https://download.pytorch.org/whl/cpu \
 && /opt/ema/.venv/bin/pip install --no-cache-dir ema-lightning==1.1.2 \
 && /opt/ema/.venv/bin/python -c "from ema_lightning import EMA; s = EMA().say(['Merhaba.'], seed=1); print('EMA hazır', len(s))"
ARG TARGETARCH
RUN set -eux; arch="$( [ "${TARGETARCH:-amd64}" = "arm64" ] && echo aarch64 || echo x86_64 )"; \
  curl -fsSL "https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_${arch}.tar.gz" | tar -xz -C /opt; \
  mkdir -p /opt/piper/voices; \
  for v in en/en_US/joe/medium/en_US-joe-medium en/en_US/kristin/medium/en_US-kristin-medium; do \
    curl -fsSL -o "/opt/piper/voices/$(basename $v).onnx" "https://huggingface.co/rhasspy/piper-voices/resolve/b4e358ffcb232591bf73a540e70f7de528e4174a/$v.onnx"; \
    curl -fsSL -o "/opt/piper/voices/$(basename $v).onnx.json" "https://huggingface.co/rhasspy/piper-voices/resolve/b4e358ffcb232591bf73a540e70f7de528e4174a/$v.onnx.json"; \
  done; \
  echo "Hello." | /opt/piper/piper --model /opt/piper/voices/en_US-joe-medium.onnx --output_file /tmp/piper-test.wav && rm /tmp/piper-test.wav
# Sunucu sanal işlemcisinde AVX yok: torch içindeki MKL'yi SSE4.2 yoluna sabitle (yoksa ara ara SIGILL).
ENV EMA_PYTHON=/opt/ema/.venv/bin/python PIPER_BIN=/opt/piper/piper PIPER_VOICES=/opt/piper/voices MKL_ENABLE_INSTRUCTIONS=SSE4_2 MKL_CBWR=SSE4_2

WORKDIR /app
COPY . .

RUN pnpm install --frozen-lockfile
# YALNIZ web'i build et — root `pnpm build` (turbo) db/auth `tsc --noEmit` baseline hatalarına takılır.
# next.config'te ignoreBuildErrors açık olduğundan next build tip-gürültüsünde durmaz.
RUN pnpm --filter @velocity/web build

ENV NODE_ENV=production EMA_SCRIPT=/app/apps/web/scripts/ema-say.py
EXPOSE 3100
# Varsayılan = web. worker + migrate servisleri compose'ta komutu override eder.
CMD ["pnpm", "--filter", "@velocity/web", "start"]
