#!/bin/zsh
# SeroDr Durum — kullanırken oluşan görünüm durumunu yedekler / geri yükler.
# Yedek bu klasörün içindeki durum/ klasörüne yazılır; SeroDr klasörüyle birlikte taşınır.
# Taşınanlar: kenar çubuğu ve panel boyutları, açık düzen, filtreler, alan simgeleri,
# sabitlemeler, panel tercihleri, pencere boyutu, mod kayıtları.
# Taşınmayanlar: alanların kendisi, sekmeler ve terminaller (herdr-core'da yaşar).
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
HERDR_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
STORE="$SCRIPT_DIR/durum"
FILES=(shared.json view.json window.json windows.json)
DIRS=(data layouts/.state)

pause() { echo ""; read -k 1 "?Kapatmak için bir tuşa bas..." || true; echo ""; }

herdr_open() {
  command -v herdr-app >/dev/null 2>&1 && herdr-app status >/dev/null 2>&1
}

save_state() {
  if [ ! -d "$HERDR_HOME" ]; then
    echo "Herdr klasörü bulunamadı: $HERDR_HOME"; return 1
  fi
  local stamp="$(date +%Y%m%d-%H%M%S)"
  local tmp="$STORE.yeni-$stamp"
  mkdir -p "$tmp"
  local n=0
  for f in "${FILES[@]}"; do
    [ -f "$HERDR_HOME/$f" ] && cp "$HERDR_HOME/$f" "$tmp/" && n=$((n + 1))
  done
  for d in "${DIRS[@]}"; do
    if [ -d "$HERDR_HOME/$d" ]; then
      mkdir -p "$tmp/$(dirname "$d")"
      cp -R "$HERDR_HOME/$d" "$tmp/$d" && n=$((n + 1))
    fi
  done
  date "+%Y-%m-%d %H:%M:%S" > "$tmp/TARIH.txt"
  # Eski yedek silinmez: ~/.serodr-backups altına taşınır, yenisi yerine konur
  local old="$HOME/.serodr-backups/durum-eski-$stamp"
  if [ -d "$STORE" ]; then mkdir -p "$HOME/.serodr-backups"; mv "$STORE" "$old"; fi
  mv "$tmp" "$STORE"
  echo "✓ Durum yedeklendi ($n öğe): $STORE"
  [ -d "$old" ] && echo "  Bir önceki yedek: $old"
}

restore_state() {
  if [ ! -d "$STORE" ]; then
    echo "Yedek bulunamadı: $STORE"
    echo "Önce eski makinede/kurulumda '1) Yedekle' çalıştır."; return 1
  fi
  echo "Yedek tarihi: $(cat "$STORE/TARIH.txt" 2>/dev/null || echo bilinmiyor)"
  if herdr_open; then
    echo ""
    echo "Herdr penceresi açık. Herdr kapanırken bu dosyaların üzerine yazar."
    echo "Herdr'i kapat (Cmd+Q), sonra Enter'a bas. İptal için Ctrl+C."
    read -r _ || return 1
    if herdr_open; then echo "Herdr hâlâ açık; geri yükleme yapılmadı."; return 1; fi
  fi
  mkdir -p "$HERDR_HOME"
  # Şu anki durumu ezmeden önce ~/.serodr-backups altına al
  local safety="$HOME/.serodr-backups/durum-oncesi-$(date +%Y%m%d-%H%M%S)"
  mkdir -p "$safety"
  for f in "${FILES[@]}"; do [ -f "$HERDR_HOME/$f" ] && cp "$HERDR_HOME/$f" "$safety/"; done
  for d in "${DIRS[@]}"; do
    [ -d "$HERDR_HOME/$d" ] && mkdir -p "$safety/$(dirname "$d")" && cp -R "$HERDR_HOME/$d" "$safety/$d"
  done
  local n=0
  for f in "${FILES[@]}"; do
    [ -f "$STORE/$f" ] && cp "$STORE/$f" "$HERDR_HOME/" && n=$((n + 1))
  done
  for d in "${DIRS[@]}"; do
    if [ -d "$STORE/$d" ]; then
      mkdir -p "$HERDR_HOME/$d"
      cp -R "$STORE/$d/." "$HERDR_HOME/$d/" && n=$((n + 1))
    fi
  done
  echo "✓ Durum geri yüklendi ($n öğe). Herdr'i açabilirsin."
  echo "  Önceki halin: $safety"
}

clear
echo "=========================================="
echo "  SeroDr Durum — Yedekle / Geri Yükle"
echo "=========================================="
echo ""
echo "Herdr : $HERDR_HOME"
echo "Yedek : $STORE"
echo ""
echo "  1) Yedekle     (bu makinedeki görünüm durumunu SeroDr klasörüne al)"
echo "  2) Geri yükle  (SeroDr klasöründeki durumu Herdr'e uygula)"
echo ""
read -k 1 "secim?Seçim (1/2): " || secim=""
echo ""; echo ""
case "$secim" in
  1) save_state ;;
  2) restore_state ;;
  *) echo "İptal edildi." ;;
esac
pause
