#!/usr/bin/env python3
# Turns one skill or one user-scope MCP server off/on for the Beceriler panel.
# argv: skill|mcp  off|on  <name>   -- prints one JSON {ok, mesaj}.
# Safety: validated names, no shell, a 0600 backup before touching ~/.claude.json, one log line per run.
import json
import os
import re
import shutil
import subprocess
import sys
import time

HOME = os.path.expanduser("~")
SKILLS = os.path.join(HOME, ".claude", "skills")
SKILLS_PASSIVE = os.path.join(HOME, ".claude", "skills-pasif")
CLAUDE_JSON = os.path.join(HOME, ".claude.json")
STATE_DIR = os.path.join(HOME, ".config", "herdr-app", "skills-mcp")
PASSIVE_MCP = os.path.join(STATE_DIR, "mcp-pasif.json")
BACKUP_DIR = os.path.join(STATE_DIR, "backup")
LOG = os.path.join(STATE_DIR, "log.jsonl")
NAME = re.compile(r"^[A-Za-z0-9._:-]+$")


def emit(ok, msg):
    print(json.dumps({"ok": bool(ok), "mesaj": str(msg)}, ensure_ascii=False))
    sys.exit(0)


def valid_name(name):
    return bool(NAME.match(name or "")) and ".." not in name and "/" not in name


def log(kind, action, name, ok, result):
    try:
        os.makedirs(STATE_DIR, mode=0o700, exist_ok=True)
        line = json.dumps({"at": int(time.time() * 1000), "kind": kind, "action": action, "name": name, "ok": bool(ok), "result": str(result)[:200]}, ensure_ascii=False)
        fd = os.open(LOG, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
        with os.fdopen(fd, "a", encoding="utf-8") as f:
            f.write(line + "\n")
    except OSError:
        pass


def claude_bin():
    found = shutil.which("claude")
    if found:
        return found
    for cand in (os.path.join(HOME, ".local", "bin", "claude"), "/opt/homebrew/bin/claude"):
        if os.path.isfile(cand) and os.access(cand, os.X_OK):
            return cand
    return None


# ---- skills: rename between skills/ and skills-pasif/ (a symlink moves as a link, its target is untouched). ----
def skill(action, name):
    src, dst = (SKILLS, SKILLS_PASSIVE) if action == "off" else (SKILLS_PASSIVE, SKILLS)
    src_path, dst_path = os.path.join(src, name), os.path.join(dst, name)
    if not os.path.lexists(src_path):
        return False, "beceri bulunamadı"
    if os.path.lexists(dst_path):
        return False, "hedefte aynı ad zaten var"
    try:
        os.makedirs(dst, mode=0o700, exist_ok=True)
        os.rename(src_path, dst_path)
    except OSError as e:
        return False, f"taşınamadı: {e.strerror or e}"
    return True, "kapatıldı" if action == "off" else "açıldı"


# ---- MCP: back up, park the server's JSON in mcp-pasif.json, then let the claude CLI change user scope. ----
def read_claude_json():
    with open(CLAUDE_JSON, "r", encoding="utf-8") as f:
        return json.load(f)


def read_passive():
    try:
        with open(PASSIVE_MCP, "r", encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return []
    if isinstance(data, dict):
        data = data.get("servers", [])
    return [e for e in data if isinstance(e, dict) and e.get("name")] if isinstance(data, list) else []


def write_passive(entries):
    os.makedirs(STATE_DIR, mode=0o700, exist_ok=True)
    tmp = PASSIVE_MCP + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(entries, f, ensure_ascii=False)
    os.replace(tmp, PASSIVE_MCP)
    os.chmod(PASSIVE_MCP, 0o600)


def backup_claude_json():
    os.makedirs(BACKUP_DIR, mode=0o700, exist_ok=True)
    with open(CLAUDE_JSON, "rb") as f:
        data = f.read()
    stamp = time.strftime("%Y%m%d-%H%M%S")
    dst = os.path.join(BACKUP_DIR, f"claude.json.{stamp}")
    n = 1
    while os.path.exists(dst):
        dst = os.path.join(BACKUP_DIR, f"claude.json.{stamp}-{n}")
        n += 1
    fd = os.open(dst, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(data)
    return dst


def run_claude(args):
    return subprocess.run(args, capture_output=True, text=True, timeout=30)


def mcp(action, name):
    claude = claude_bin()
    if not claude:
        return False, "claude komutu bulunamadı (PATH, ~/.local/bin, /opt/homebrew/bin)"

    if action == "off":
        try:
            data = read_claude_json()
        except (OSError, ValueError) as e:
            return False, f"~/.claude.json okunamadı: {e}"
        cfg = (data.get("mcpServers") or {}).get(name)
        if not isinstance(cfg, dict):
            return False, "MCP sunucusu bulunamadı"
        before = read_passive()
        try:
            backup_claude_json()
        except OSError as e:
            return False, f"yedek alınamadı: {e.strerror or e}"
        # The parked entry is the full flat server JSON ({"name": ..., **config}), so "on" can add it back verbatim.
        write_passive([e for e in before if e.get("name") != name] + [{"name": name, **cfg}])
        r = run_claude([claude, "mcp", "remove", name, "-s", "user"])
        if r.returncode != 0:
            write_passive(before)
            return False, (r.stderr or r.stdout or "claude mcp remove başarısız").strip()[:160]
        return True, "kapatıldı"

    entries = read_passive()
    entry = next((e for e in entries if e.get("name") == name), None)
    if not entry:
        return False, "pasif kayıt bulunamadı"
    cfg = {k: v for k, v in entry.items() if k != "name"}
    r = run_claude([claude, "mcp", "add-json", name, json.dumps(cfg, ensure_ascii=False), "-s", "user"])
    if r.returncode != 0:
        return False, (r.stderr or r.stdout or "claude mcp add-json başarısız").strip()[:160]
    write_passive([e for e in entries if e.get("name") != name])
    return True, "açıldı"


def main():
    if len(sys.argv) != 4:
        emit(False, "kullanım: act.py skill|mcp off|on <ad>")
    kind, action, name = sys.argv[1], sys.argv[2], sys.argv[3]
    if kind not in ("skill", "mcp") or action not in ("off", "on"):
        emit(False, "geçersiz tür ya da işlem")
    if not valid_name(name):
        emit(False, "geçersiz ad")
    try:
        ok, msg = skill(action, name) if kind == "skill" else mcp(action, name)
    except subprocess.TimeoutExpired:
        ok, msg = False, "claude komutu zaman aşımına uğradı"
    except Exception as e:  # noqa: BLE001 - one JSON line back to the panel, always
        ok, msg = False, f"beklenmeyen hata: {type(e).__name__}"
    log(kind, action, name, ok, msg)
    emit(ok, msg)


if __name__ == "__main__":
    main()
