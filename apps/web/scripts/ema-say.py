"""EMA Lightning köprüsü (canberk7/ema-lightning, Apache-2.0): istek dosyasındaki metinleri tek seferde okur.
# Kaynak: AI-Video-Factory scripts/ema-say.py (MIT). PivoXML worker'ı ürün videosu seslendirmesi için çağırır (lib/productVideo/tts.ts).

Kullanım: python ema-say.py --istek istek.json --cikti klasör
  istek.json: {"texts": ["...", "..."], "seed": 1}
  çıktı: <i>.wav (16 bit PCM, mono) ve kelimeler.json ([[{"text", "start", "end"}], ...], saniye)

Model süreç başına bir kez yüklenir; bütün metinler aynı `say()` çağrısında toplu okunur. Ağırlıklar ve önbellek,
kurulumun klasöründe (`.data/tts/ema/`) tutulur ki sunucuya taşınırken kullanıcı klasörüne dağılmasın.
"""

import argparse
import json
import os
import sys
import wave
from pathlib import Path

# sys.prefix sanal ortamın kendisi (.data/tts/ema/.venv); yorumlayıcı yolu Linux'ta sistem Python'una bağlantıdır.
HOME = Path(sys.prefix).parent
os.environ.setdefault("HF_HOME", str(HOME / "hf"))
os.environ.setdefault("XDG_CACHE_HOME", str(HOME / "cache"))

import numpy as np  # noqa: E402
from ema_lightning import EMA  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--istek", required=True)
    parser.add_argument("--cikti", required=True)
    args = parser.parse_args()
    request = json.loads(Path(args.istek).read_text(encoding="utf-8"))
    texts = [str(t) for t in request["texts"]]
    out = Path(args.cikti)
    out.mkdir(parents=True, exist_ok=True)
    speeches = EMA().say(texts, seed=int(request.get("seed", 1)))
    words = []
    if len(speeches) != len(texts):
        print(f"beklenen {len(texts)} ses, gelen {len(speeches)}", file=sys.stderr)
        return 1
    for index, speech in enumerate(speeches):
        # Okunacak bir şeyi olmayan metin boş ses verir (ses dizisi boş, örnek hızı belirsiz olabilir).
        audio = np.zeros(0, dtype=np.float32) if speech.audio is None else np.asarray(speech.audio, dtype=np.float32)
        pcm = (np.clip(audio, -1.0, 1.0) * 32767).astype("<i2")
        with wave.open(str(out / f"{index}.wav"), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(int(speech.sample_rate or 48000))
            w.writeframes(pcm.tobytes())
        words.append([{"text": str(x.text), "start": float(x.start), "end": float(x.end)} for x in (speech.words or [])])
    (out / "kelimeler.json").write_text(json.dumps(words, ensure_ascii=False), encoding="utf-8")
    print(f"bitti: {len(texts)} metin, {sum(s.duration for s in speeches):.1f} sn ses", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
