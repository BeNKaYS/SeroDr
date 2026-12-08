#!/bin/sh
set -eu

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
BACKUP_SCRIPT="$SCRIPT_DIR/mods/sero-better-setting/backup.py"

clear
echo "=================================================="
echo "  Herdr Tam Kaldırma (HerdrUninstall)"
echo "=================================================="
echo ""
echo "SİLİNECEKLER (yalnız Herdr uygulaması ve kalıntıları):"
echo "  • Çalışan Herdr / herdr-core / shepherdr süreçleri ve LaunchAgents"
echo "  • /Applications/Herdr*.app (varsa)"
echo "  • ~/.config/herdr* ve ~/.config/shepherdr"
echo "  • ~/.local/share/herdr* ve ~/.local/share/shepherdr"
echo "  • ~/.local/state/herdr* ve ~/.local/state/shepherdr"
echo "  • ~/.herdr"
echo "  • ~/Library/{Caches,Preferences,Logs,Saved Application State}/*herdr*"
echo "  • ~/.local/bin/{herdr,herdr-app,hc} (varsa)"
echo ""
echo "KORUNACAKLAR (DOKUNULMAZ):"
echo "  ✓ Proje klasörün : $SCRIPT_DIR"
echo "  ✓ Yedeklerin     : $HOME/.serodr-backups"
echo "  ✓ Ajan geçmişin  : ~/.claude, ~/.codex, ~/.gemini"
echo ""

# Opsiyonel son oturum yedeği
if [ -f "$BACKUP_SCRIPT" ] && command -v python3 >/dev/null 2>&1; then
  printf "Silmeden önce ~/.serodr-backups/ altına son bir oturum yedeği alınsın mı? [E/h]: "
  read ans_bk || ans_bk=""
  case "$ans_bk" in
    n|N|h|H) ;;
    *)
      echo "→ Oturum yedeği alınıyor..."
      python3 "$BACKUP_SCRIPT" create --note "HerdrUninstall öncesi otomatik yedek" >/dev/null 2>&1 && echo "✓ Yedek alındı (~/.serodr-backups/)." || echo "ℹ Yedek alınamadı veya yedeklenecek oturum yok."
      echo ""
      ;;
  esac
fi

printf "Devam etmek için büyük harfle EVET yazıp Enter'a bas (iptal için boş bırak): "
read confirm || confirm=""
if [ "$confirm" != "EVET" ]; then
  echo ""
  echo "İptal edildi. Hiçbir dosya silinmedi."
  printf "Kapatmak için Enter'a bas..."
  read _ || true
  exit 0
fi

echo ""
echo "1) Arka plan servisleri ve süreçler kapatılıyor..."
for plist in "$HOME/Library/LaunchAgents"/*herdr* "$HOME/Library/LaunchAgents"/*shepherdr*; do
  [ -e "$plist" ] || continue
  launchctl bootout "gui/$(id -u)" "$plist" >/dev/null 2>&1 || launchctl unload "$plist" >/dev/null 2>&1 || true
  rm -f "$plist"
  echo "  - LaunchAgent kaldırıldı: $(basename "$plist")"
done

for proc in "Herdr" "Herdr Core" "herdr-app" "herdr-core" "shepherdr"; do
  pkill -TERM -x "$proc" >/dev/null 2>&1 || true
done
sleep 1
for proc in "Herdr" "Herdr Core" "herdr-app" "herdr-core" "shepherdr"; do
  pkill -KILL -x "$proc" >/dev/null 2>&1 || true
done

echo "2) Herdr uygulama ve veri klasörleri siliniyor..."
remove_path() {
  target="$1"
  [ -e "$target" ] || [ -L "$target" ] || return 0
  if rm -rf "$target" 2>/dev/null; then
    echo "  ✓ Silindi: $target"
  else
    echo "  ! Yetki gerekti (atlandı, gerekirse elle sil): $target"
  fi
}

for p in \
  "/Applications/Herdr.app" \
  "/Applications/Herdr Core.app" \
  "$HOME/Applications/Herdr.app" \
  "$HOME/Applications/Herdr Core.app" \
  "$HOME/.config/herdr-app" \
  "$HOME/.config/herdr" \
  "$HOME/.config/herdr-mods" \
  "$HOME/.config/herdr-shared" \
  "$HOME/.config/shepherdr" \
  "$HOME/.local/share/herdr" \
  "$HOME/.local/share/herdr-core" \
  "$HOME/.local/share/shepherdr" \
  "$HOME/.local/state/herdr" \
  "$HOME/.local/state/herdr-core" \
  "$HOME/.local/state/herdr-filetree" \
  "$HOME/.local/state/herdr-tower" \
  "$HOME/.local/state/shepherdr" \
  "$HOME/.herdr" \
  "$HOME/.local/bin/herdr" \
  "$HOME/.local/bin/herdr-app" \
  "$HOME/.local/bin/hc"
do
  remove_path "$p"
done

for p in \
  "$HOME/Library/Application Support"/*herdr* \
  "$HOME/Library/Application Support"/*Herdr* \
  "$HOME/Library/Caches"/*herdr* \
  "$HOME/Library/Caches"/*Herdr* \
  "$HOME/Library/Preferences"/*herdr* \
  "$HOME/Library/Preferences"/*Herdr* \
  "$HOME/Library/Logs"/*herdr* \
  "$HOME/Library/Logs"/*Herdr* \
  "$HOME/Library/Saved Application State"/*herdr* \
  "$HOME/Library/Saved Application State"/*Herdr*
do
  [ -e "$p" ] || [ -L "$p" ] || continue
  remove_path "$p"
done

echo ""
echo "=================================================="
echo "  Herdr tamamen kaldırıldı!"
echo "=================================================="
echo ""
echo "Proje klasörün ($SCRIPT_DIR) ve yedeklerin ($HOME/.serodr-backups) korundu."
echo "Sıfırdan Herdr kurduktan sonra SeroDr-Kur.command ile temiz kurulum yapabilirsin."
echo ""
printf "Kapatmak için Enter'a bas..."
read _ || true
