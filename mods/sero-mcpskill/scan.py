#!/usr/bin/env python3
# Reads the installed skills and MCP servers for the Beceriler panel.
# Read-only: it never writes anything (and never touches ~/.claude.json); it prints one JSON object.
import json
import os
import re
import sys
import time
from urllib.parse import urlparse

HOME = os.path.expanduser("~")
SKILLS = os.path.join(HOME, ".claude", "skills")
PASSIVE = os.path.join(HOME, ".claude", "skills-pasif")
CLAUDE_JSON = os.path.join(HOME, ".claude.json")
MCP_PASSIVE = os.path.join(HOME, ".config", "herdr-app", "skills-mcp", "mcp-pasif.json")
KEY = re.compile(r"^[A-Za-z_][\w-]*\s*:")


def description_of(path):
    """The SKILL.md frontmatter `description:`, folded onto one line and capped at 140 chars."""
    try:
        with open(os.path.join(path, "SKILL.md"), "r", encoding="utf-8", errors="replace") as f:
            text = f.read(8000)
    except OSError:
        return ""
    if not text.startswith("---"):
        return ""
    end = text.find("\n---", 3)
    fm = text[3:end if end >= 0 else len(text)]
    out, capture = [], False
    for line in fm.splitlines():
        if re.match(r"^\s*description\s*:", line):
            capture = True
            out.append(re.sub(r"^\s*description\s*:\s*", "", line).strip())
            continue
        if capture:
            if KEY.match(line):
                break
            out.append(line.strip())
    desc = " ".join(x for x in out if x and x not in (">", "|", ">-", "|-", ">+", "|+"))
    desc = re.sub(r"\s+", " ", desc).strip().strip('"').strip("'")
    return desc[:140]


def skills_in(root, active):
    out = []
    if not os.path.isdir(root):
        return out
    for name in sorted(os.listdir(root)):
        path = os.path.join(root, name)
        if not os.path.isdir(path) or not os.path.isfile(os.path.join(path, "SKILL.md")):
            continue
        out.append({
            "name": name,
            "description": description_of(path),
            "active": active,
            "symlink": os.path.realpath(path) if os.path.islink(path) else None,
            "path": path,
        })
    return out


def endpoint(cfg):
    """Command name or URL host only: never arguments, env values or tokens."""
    if cfg.get("url"):
        try:
            return {"url": urlparse(str(cfg["url"])).hostname or ""}
        except ValueError:
            return {"url": ""}
    if cfg.get("command"):
        return {"command": os.path.basename(str(cfg["command"]))}
    return {}


def mcp_servers():
    try:
        with open(CLAUDE_JSON, "r", encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        data = {}
    out = []
    for name, cfg in (data.get("mcpServers") or {}).items():
        if not isinstance(cfg, dict):
            continue
        out.append({"name": str(name), "type": str(cfg.get("type") or ("url" if cfg.get("url") else "stdio")), "active": True, **endpoint(cfg)})
    # Servers kept aside by the panel live in its own file, by name (or as small objects); they are shown as passive.
    try:
        with open(MCP_PASSIVE, "r", encoding="utf-8") as f:
            passive = json.load(f)
    except (OSError, ValueError):
        passive = []
    entries = passive.get("servers", []) if isinstance(passive, dict) else passive if isinstance(passive, list) else []
    for e in entries:
        if isinstance(e, str):
            out.append({"name": e, "type": "stdio", "active": False})
        elif isinstance(e, dict) and e.get("name"):
            out.append({"name": str(e["name"]), "type": str(e.get("type") or "stdio"), "active": False, **endpoint(e)})
    return out


def main():
    payload = {"at": int(time.time() * 1000), "skills": skills_in(SKILLS, True) + skills_in(PASSIVE, False), "mcp": mcp_servers()}
    json.dump(payload, sys.stdout, ensure_ascii=False)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
