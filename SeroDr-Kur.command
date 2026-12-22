#!/bin/zsh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
HERDR_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="$HOME/.serodr-backups/kurulum-oncesi-$STAMP"
VERSION="2.0.3"
if [ -f "$SCRIPT_DIR/version.json" ] && command -v python3 >/dev/null 2>&1; then
  VERSION="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1], encoding="utf-8")).get("surum","2.0.3"))' "$SCRIPT_DIR/version.json" 2>/dev/null || echo "2.0.3")"
fi

clear
echo "=========================================="
echo "  SeroDr v$VERSION — Herdr Temiz Kurulum"
echo "=========================================="
echo ""
echo "Kaynak : $SCRIPT_DIR"
echo "Hedef  : $HERDR_HOME"
echo ""

if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 bulunamadı. Ayarları koruyarak kurulum için Python 3 gerekli."
  read -k 1 "?Kapatmak için bir tuşa bas..." || true
  exit 1
fi

if [ ! -d "$HERDR_HOME" ]; then
  echo "Bilgi: $HERDR_HOME henüz yok (sıfır kurulum), klasörler oluşturuluyor."
fi
mkdir -p "$HERDR_HOME/layouts" "$HERDR_HOME/themes" "$HERDR_HOME/mods" "$HERDR_HOME/fonts"

# 1) Üzerine yazılacak mevcut dosyaları ~/.serodr-backups altında yedekle
NEED_BACKUP=0
[ -f "$HERDR_HOME/keys.json" ] && NEED_BACKUP=1
[ -f "$HERDR_HOME/programs.json" ] && NEED_BACKUP=1
[ -f "$HERDR_HOME/settings.json" ] && NEED_BACKUP=1
[ -d "$HERDR_HOME/mods/sero-spaces/custom-icons" ] && NEED_BACKUP=1
for f in "$SCRIPT_DIR/layouts"/*; do
  [ -f "$f" ] || continue
  [ -f "$HERDR_HOME/layouts/$(basename "$f")" ] && NEED_BACKUP=1
done
for f in "$SCRIPT_DIR/themes"/*; do
  [ -f "$f" ] || continue
  [ -f "$HERDR_HOME/themes/$(basename "$f")" ] && NEED_BACKUP=1
done

if [ "$NEED_BACKUP" -eq 1 ]; then
  mkdir -p "$BACKUP_DIR/layouts" "$BACKUP_DIR/themes"
  [ -f "$HERDR_HOME/keys.json" ] && cp "$HERDR_HOME/keys.json" "$BACKUP_DIR/"
  [ -f "$HERDR_HOME/programs.json" ] && cp "$HERDR_HOME/programs.json" "$BACKUP_DIR/"
  [ -f "$HERDR_HOME/settings.json" ] && cp "$HERDR_HOME/settings.json" "$BACKUP_DIR/"
  if [ -d "$HERDR_HOME/mods/sero-spaces/custom-icons" ]; then
    mkdir -p "$BACKUP_DIR/mods/sero-spaces"
    cp -R "$HERDR_HOME/mods/sero-spaces/custom-icons" "$BACKUP_DIR/mods/sero-spaces/"
  fi
  for f in "$SCRIPT_DIR/layouts"/*; do
    [ -f "$f" ] || continue
    base="$(basename "$f")"
    [ -f "$HERDR_HOME/layouts/$base" ] && cp "$HERDR_HOME/layouts/$base" "$BACKUP_DIR/layouts/"
  done
  for f in "$SCRIPT_DIR/themes"/*; do
    [ -f "$f" ] || continue
    base="$(basename "$f")"
    [ -f "$HERDR_HOME/themes/$base" ] && cp "$HERDR_HOME/themes/$base" "$BACKUP_DIR/themes/"
  done
  echo "✓ Mevcut ayarlar yedeklendi: $BACKUP_DIR"
fi

# 2) Layout, tema, sero-* modları, programs.json ve bin araçlarını kopyala
LAYOUT_COUNT=0
for f in "$SCRIPT_DIR/layouts"/*; do
  [ -f "$f" ] || continue
  cp "$f" "$HERDR_HOME/layouts/"
  [[ "$f" == *.json ]] && LAYOUT_COUNT=$((LAYOUT_COUNT + 1))
done

THEME_COUNT=0
for f in "$SCRIPT_DIR/themes"/*; do
  [ -f "$f" ] || continue
  cp "$f" "$HERDR_HOME/themes/"
  [[ "$f" == *.json ]] && THEME_COUNT=$((THEME_COUNT + 1))
done

# sero-90s düzeninin yazı tipleri (Herdr açılışta yükler); aynı adlı dosya yalnızca güncellenir
FONT_COUNT=0
for f in "$SCRIPT_DIR/fonts"/*; do
  [ -f "$f" ] || continue
  cp "$f" "$HERDR_HOME/fonts/"
  [[ "$f" == *.ttf ]] && FONT_COUNT=$((FONT_COUNT + 1))
done

MOD_COUNT=0
for mod_dir in "$SCRIPT_DIR/mods"/*; do
  [ -d "$mod_dir" ] || continue
  name="$(basename "$mod_dir")"
  PRESERVE_ICONS=""
  if [ -d "$HERDR_HOME/mods/$name/custom-icons" ]; then
    PRESERVE_ICONS="$(mktemp -d)"
    cp -R "$HERDR_HOME/mods/$name/custom-icons" "$PRESERVE_ICONS/custom-icons"
  fi
  rm -rf "$HERDR_HOME/mods/$name"
  mkdir -p "$HERDR_HOME/mods/$name"
  # Herdr yarım kopyalanmış bir mod yüklemesin: bildirim önce, main.js en son.
  [ -f "$mod_dir/mod.json" ] && cp "$mod_dir/mod.json" "$HERDR_HOME/mods/$name/mod.json"
  for entry in "$mod_dir"/*; do
    [ -e "$entry" ] || continue
    case "$(basename "$entry")" in mod.json|main.js) continue ;; esac
    cp -R "$entry" "$HERDR_HOME/mods/$name/"
  done
  if [ -n "$PRESERVE_ICONS" ] && [ -d "$PRESERVE_ICONS/custom-icons" ]; then
    cp -R "$PRESERVE_ICONS/custom-icons" "$HERDR_HOME/mods/$name/"
    rm -rf "$PRESERVE_ICONS"
  fi
  [ -f "$mod_dir/main.js" ] && cp "$mod_dir/main.js" "$HERDR_HOME/mods/$name/main.js"
  MOD_COUNT=$((MOD_COUNT + 1))
done

if [ -f "$SCRIPT_DIR/programs.json" ]; then
  cp "$SCRIPT_DIR/programs.json" "$HERDR_HOME/programs.json"
fi
if [ -f "$SCRIPT_DIR/version.json" ]; then
  cp "$SCRIPT_DIR/version.json" "$HERDR_HOME/serodr-version.json"
fi

if [ -d "$SCRIPT_DIR/bin" ]; then
  mkdir -p "$HOME/.local/bin"
  for b in "$SCRIPT_DIR/bin"/*; do
    [ -f "$b" ] || continue
    [[ "$b" == *.ps1 || "$b" == *.cmd || "$b" == *.bat ]] && continue
    cp "$b" "$HOME/.local/bin/$(basename "$b")"
    chmod +x "$HOME/.local/bin/$(basename "$b")"
  done
fi

echo "✓ Kopyalandı: $LAYOUT_COUNT düzen, $THEME_COUNT tema, $FONT_COUNT yazı tipi, $MOD_COUNT modül."

# 3) Kontrast ayarını birleştir; diğer kullanıcı ayarları ve daha yüksek kontrast korunur.
if [ -f "$SCRIPT_DIR/settings.json" ]; then
  python3 - "$SCRIPT_DIR/settings.json" "$HERDR_HOME/settings.json" <<'PY'
import json, os, stat, sys, tempfile
src_p, dst_p = sys.argv[1], os.path.realpath(sys.argv[2])
with open(src_p, encoding="utf-8") as f:
    src = json.load(f)
if os.path.exists(dst_p):
    with open(dst_p, encoding="utf-8") as f:
        dst = json.load(f)
else:
    dst = {}
if not isinstance(dst, dict):
    raise ValueError("settings.json bir JSON nesnesi olmalı; üzerine yazılmadı.")
minimum = src["minimum_contrast"]
current = dst.get("minimum_contrast", 1)
if isinstance(current, bool) or not isinstance(current, (int, float)) or current < minimum:
    dst["minimum_contrast"] = minimum
    mode = stat.S_IMODE(os.stat(dst_p).st_mode) if os.path.exists(dst_p) else 0o600
    fd, temp = tempfile.mkstemp(prefix=".serodr-settings-", dir=os.path.dirname(dst_p))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(dst, f, indent=2, ensure_ascii=False)
            f.write("\n")
        os.chmod(temp, mode)
        os.replace(temp, dst_p)
    finally:
        if os.path.exists(temp):
            os.unlink(temp)
PY
  echo "✓ Terminal kontrastı en az 4.5 olarak ayarlandı; diğer ayarlar korundu."
fi

# 4) keys.json birleştir (mevcut kullanıcı kısayollarını korur, eski better-config'i günceller)
if [ -f "$SCRIPT_DIR/keys.json" ] && command -v python3 >/dev/null 2>&1; then
  python3 - "$SCRIPT_DIR/keys.json" "$HERDR_HOME/keys.json" <<'PY'
import json, os, sys
src_p, dst_p = sys.argv[1], sys.argv[2]
src = json.load(open(src_p, encoding="utf-8"))
dst = json.load(open(dst_p, encoding="utf-8")) if os.path.exists(dst_p) else {}
changed = False
for sec, mapping in src.items():
    cur = dst.setdefault(sec, {})
    for k, v in mapping.items():
        if k not in cur or cur.get(k) == "mod.open:better-config":
            cur[k] = v
            changed = True
if changed or not os.path.exists(dst_p):
    with open(dst_p, "w", encoding="utf-8") as f:
        json.dump(dst, f, indent=2, ensure_ascii=False)
        f.write("\n")
PY
  echo "✓ Kısayollar birleştirildi (⌘⌥, → SeroBetterSetting)."
fi

# 5) sero-90s düzenini aç: Herdr açıksa hemen geç, kapalıysa ilk açılışta gelsin
echo ""
if command -v herdr-app >/dev/null 2>&1 && { herdr-app do layout.switch --name sero-90s >/dev/null 2>&1 || herdr-app do layout.switch '{"name":"sero-90s"}' >/dev/null 2>&1; }; then
  echo "✓ Herdr 'sero-90s' düzenine geçirildi."
else
  # Herdr kapalı: gösterilecek düzeni shared.json'a yaz (diğer anahtarlar korunur)
  python3 - "$HERDR_HOME/shared.json" <<'PY'
import json, os, sys
p = sys.argv[1]
try:
    d = json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {}
except Exception:
    d = None
if isinstance(d, dict):
    d["layout"] = "sero-90s"
    with open(p, "w", encoding="utf-8") as f:
        json.dump(d, f, indent=2, ensure_ascii=False)
PY
  echo "✓ Herdr açıldığında 'sero-90s' düzeniyle başlayacak (Cmd+Shift+L ile 'sero-herdr'e geçebilirsin)."
fi

echo ""
echo "=========================================="
echo "  SeroDr v$VERSION kurulumu tamamlandı!"
echo "=========================================="
echo ""
read -k 1 "?Kapatmak için bir tuşa bas..." || true
echo ""
