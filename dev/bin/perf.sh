#!/usr/bin/env bash
# Önbelleksiz HTML üretim süresi (10 tekrar ortalaması) + sayfa başına tema varlıkları (istek sayısı, bayt).
set -uo pipefail
B=http://localhost:8090
urls=("/" "/kategori/yazici-sarf-malzemeleri/" "/urun/zig-kurecolor-murekkep-kcr-25-821-pale-gray/" "/magaza/" "/sepet/")
printf "%-55s %10s %10s %8s %8s %8s\n" "URL" "TTFB(ms)" "HTML(KB)" "DOM" "CSS(KB)" "JS(KB)"
for u in "${urls[@]}"; do
  tot=0
  for i in $(seq 1 10); do t=$(curl -s -o /dev/null -w "%{time_starttransfer}" "$B$u?nocache=$RANDOM$i"); tot=$(echo "$tot + $t" | bc -l); done
  avg=$(echo "$tot * 100" | bc -l | cut -d. -f1)
  html=$(curl -s "$B$u")
  kb=$(( ${#html} / 1024 ))
  dom=$(printf "%s" "$html" | grep -o "<[a-zA-Z][a-zA-Z0-9-]*" | wc -l | tr -d ' ')
  css=$(printf "%s" "$html" | grep -o 'uploads/pivomart/cache/[0-9a-f]*\.css' | head -1)
  js=$(printf "%s" "$html" | grep -o 'uploads/pivomart/cache/[0-9a-f]*\.js' | head -1)
  cs=$( [ -n "$css" ] && curl -s "$B/wp-content/$css" | wc -c || echo 0 ); jss=$( [ -n "$js" ] && curl -s "$B/wp-content/$js" | wc -c || echo 0 )
  printf "%-55s %10s %10s %8s %8s %8s\n" "$u" "$avg" "$kb" "$dom" "$(( cs / 1024 ))" "$(( jss / 1024 ))"
done
