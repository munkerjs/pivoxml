#!/usr/bin/env bash
# Paralel parçalı indirme (bağlantı başına yavaş hatlar için): pdl.sh <url> <çıktı> [parça]
set -euo pipefail
url=$1; out=$2; n=${3:-8}
size=$(curl -sIL "$url" | awk 'tolower($1)=="content-length:"{v=$2} END{gsub("\r","",v); print v}')
[ -n "$size" ] || { echo "boyut alınamadı"; exit 1; }
chunk=$(( (size + n - 1) / n )); pids=()
for i in $(seq 0 $((n-1))); do
  s=$((i*chunk)); e=$(( s+chunk-1 )); [ $e -ge $size ] && e=$((size-1))
  ( for t in 1 2 3 4 5; do curl -sfL --max-time 900 -r $s-$e -o "$out.part$i" "$url" && [ "$(stat -f %z "$out.part$i")" -eq $((e-s+1)) ] && exit 0; sleep 2; done; exit 1 ) & pids+=($!)
done
for p in "${pids[@]}"; do wait $p; done
cat $(for i in $(seq 0 $((n-1))); do echo "$out.part$i"; done) > "$out"; rm -f "$out".part*
echo "$out $(stat -f %z "$out") / $size"
