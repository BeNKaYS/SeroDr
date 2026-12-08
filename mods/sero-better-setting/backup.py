#!/usr/bin/env python3
"""SeroBetterSetting oturum ve sohbet yedekleme / geri yükleme aracı.

Yedekler ~/.serodr-backups/ altında saklanır; ~/.config/herdr-app silinse bile korunur.
"""
import argparse
import datetime
import json
import os
import shutil
import sys
from pathlib import Path

HOME = Path.home()
BACKUP_ROOT = HOME / ".serodr-backups"
APP_HOME = Path(os.environ.get("HERDR_APP_HOME") or (HOME / ".config" / "herdr-app"))
CORE_STATE = HOME / ".local" / "state" / "herdr-core" / "default"
HERDR_CFG = HOME / ".config" / "herdr"

APP_FILES = (
    "shared.json",
    "view.json",
    "window.json",
    "settings.json",
    "keys.json",
    "programs.json",
    "seen.json",
)


def emit(obj, code=0):
    print(json.dumps(obj, ensure_ascii=False))
    sys.exit(code)


def dir_size(path: Path) -> int:
    total = 0
    if not path.exists():
        return 0
    for p in path.rglob("*"):
        if p.is_file() and not p.is_symlink():
            try:
                total += p.stat().st_size
            except OSError:
                pass
    return total


def fmt_size(num: int) -> str:
    if num < 1024:
        return f"{num} B"
    for unit in ("KB", "MB", "GB"):
        num /= 1024.0
        if num < 1024 or unit == "GB":
            return f"{num:.1f} {unit}"
    return f"{num:.1f} GB"


def ignore_sockets(_directory, names):
    ignored = []
    for n in names:
        if n.endswith(".sock") or n.endswith(".lock") or ".sock." in n:
            ignored.append(n)
    return ignored


def copy_tree_safe(src: Path, dst: Path):
    if not src.exists():
        return False
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(src, dst, symlinks=True, ignore=ignore_sockets, ignore_dangling_symlinks=True)
    return True


def create_backup(note: str = "") -> dict:
    BACKUP_ROOT.mkdir(parents=True, exist_ok=True)
    now = datetime.datetime.now()
    bid = f"oturum-{now.strftime('%Y%m%d-%H%M%S')}"
    dst = BACKUP_ROOT / bid
    if dst.exists():
        bid = f"{bid}-{now.microsecond // 1000:03d}"
        dst = BACKUP_ROOT / bid

    app_dst = dst / "herdr-app-state"
    core_dst = dst / "herdr-core-default"
    sess_dst = dst / "herdr-sessions"
    app_dst.mkdir(parents=True, exist_ok=True)

    included = []
    copied_files = 0
    for fname in APP_FILES:
        src = APP_HOME / fname
        if src.is_file():
            shutil.copy2(src, app_dst / fname)
            copied_files += 1
    if (APP_HOME / "data").is_dir():
        copy_tree_safe(APP_HOME / "data", app_dst / "data")
    if copied_files > 0:
        included.append("Görünüm ve ayarlar")

    if copy_tree_safe(CORE_STATE, core_dst):
        included.append("Canlı oturumlar ve alanlar")

    sess_dst.mkdir(parents=True, exist_ok=True)
    has_sess = False
    if (HERDR_CFG / "session.json").is_file():
        shutil.copy2(HERDR_CFG / "session.json", sess_dst / "session.json")
        has_sess = True
    if (HERDR_CFG / "session-snapshots").is_dir():
        copy_tree_safe(HERDR_CFG / "session-snapshots", sess_dst / "session-snapshots")
        has_sess = True
    if has_sess:
        included.append("Oturum anlık görüntüleri")
    else:
        shutil.rmtree(sess_dst, ignore_errors=True)

    size_bytes = dir_size(dst)
    meta = {
        "id": bid,
        "created_at": now.strftime("%Y-%m-%d %H:%M:%S"),
        "note": note.strip() if note else "",
        "included": included,
        "size_bytes": size_bytes,
        "size_text": fmt_size(size_bytes),
        "path": str(dst),
    }
    (dst / "meta.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return meta


def list_backups() -> list:
    if not BACKUP_ROOT.is_dir():
        return []
    out = []
    for entry in sorted(BACKUP_ROOT.iterdir(), key=lambda p: p.name, reverse=True):
        if not entry.is_dir() or entry.name.startswith("."):
            continue
        meta_path = entry / "meta.json"
        meta = None
        if meta_path.is_file():
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
            except Exception:
                meta = None
        if not isinstance(meta, dict):
            sb = dir_size(entry)
            meta = {
                "id": entry.name,
                "created_at": datetime.datetime.fromtimestamp(entry.stat().st_mtime).strftime("%Y-%m-%d %H:%M:%S"),
                "note": "",
                "included": [],
                "size_bytes": sb,
                "size_text": fmt_size(sb),
                "path": str(entry),
            }
        else:
            meta["id"] = entry.name
            meta["path"] = str(entry)
        out.append(meta)
    return out


def safe_backup_dir(bid: str) -> Path:
    if not bid or "/" in bid or "\\" in bid or ".." in bid:
        raise ValueError("Geçersiz yedek adı.")
    target = (BACKUP_ROOT / bid).resolve()
    if target.parent != BACKUP_ROOT.resolve() or not target.is_dir():
        raise FileNotFoundError("Yedek bulunamadı.")
    return target


def restore_backup(bid: str) -> dict:
    src = safe_backup_dir(bid)
    # Önce mevcut durumu güvenlik yedeğine al
    safety = create_backup(note=f"Geri yükleme öncesi otomatik yedek ({bid})")

    app_src = src / "herdr-app-state"
    if app_src.is_dir():
        APP_HOME.mkdir(parents=True, exist_ok=True)
        for fname in APP_FILES:
            f = app_src / fname
            if f.is_file():
                shutil.copy2(f, APP_HOME / fname)
        if (app_src / "data").is_dir():
            copy_tree_safe(app_src / "data", APP_HOME / "data")

    core_src = src / "herdr-core-default"
    if core_src.is_dir():
        CORE_STATE.parent.mkdir(parents=True, exist_ok=True)
        for item in core_src.iterdir():
            dst_item = CORE_STATE / item.name
            CORE_STATE.mkdir(parents=True, exist_ok=True)
            if item.is_dir():
                copy_tree_safe(item, dst_item)
            elif item.is_file():
                shutil.copy2(item, dst_item)

    sess_src = src / "herdr-sessions"
    if sess_src.is_dir():
        HERDR_CFG.mkdir(parents=True, exist_ok=True)
        if (sess_src / "session.json").is_file():
            shutil.copy2(sess_src / "session.json", HERDR_CFG / "session.json")
        if (sess_src / "session-snapshots").is_dir():
            copy_tree_safe(sess_src / "session-snapshots", HERDR_CFG / "session-snapshots")

    return {"restored": bid, "safety_backup": safety["id"]}


def delete_backup(bid: str):
    target = safe_backup_dir(bid)
    shutil.rmtree(target)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["list", "create", "restore", "delete"])
    parser.add_argument("--id", default="")
    parser.add_argument("--note", default="")
    args = parser.parse_args()
    try:
        if args.action == "list":
            emit({"status": "ok", "root": str(BACKUP_ROOT), "backups": list_backups()})
        elif args.action == "create":
            meta = create_backup(args.note)
            emit({"status": "ok", "backup": meta, "backups": list_backups()})
        elif args.action == "restore":
            res = restore_backup(args.id)
            emit({"status": "ok", **res, "backups": list_backups()})
        elif args.action == "delete":
            delete_backup(args.id)
            emit({"status": "ok", "deleted": args.id, "backups": list_backups()})
    except Exception as e:
        emit({"status": "error", "message": str(e)}, code=1)


if __name__ == "__main__":
    main()
