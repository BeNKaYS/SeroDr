// sero-pane arka plan işlem toplayıcısı:
// 1) Herdr `hc` durumu + alt ajanlar + tüm çalışan ajanlar
// 2) Gerçek işletim sistemi süreç ağacı (ps / Win32_Process)
// 3) Claude Code / Codex oturum JSONL araç akışı
// 4) Canlı terminal ekranı (terminalRows / hc read)

import { exec, hc, home, panes, agents, terminals, terminalRows, window as herdrWindow } from "herdr";

const TAIL_BYTES = 98304; // 96 KiB: büyük oturum dosyalarını belleğe yüklemeden son adımları okur
const SCREEN_ROWS = 48;
const RECENT_FINISHED_MS = 10 * 60 * 1000;

const TOOL_LABELS = {
  Read: "Dosya oku",
  Edit: "Dosya düzenle",
  MultiEdit: "Çoklu düzenle",
  Write: "Dosya yaz",
  Bash: "Komut çalıştır",
  Grep: "Metin ara",
  Glob: "Dosya bul",
  LS: "Klasör listele",
  Agent: "Alt ajan",
  Task: "Alt görev",
  WebSearch: "Web araması",
  WebFetch: "Sayfa oku",
  TodoWrite: "Görev listesi",
  NotebookEdit: "Not defteri",
  exec_command: "Komut çalıştır",
  shell_command: "Komut çalıştır",
  apply_patch: "Yama uygula",
  update_plan: "Plan güncelle",
  write_stdin: "Girdi gönder",
  view_image: "Görsel incele",
};

const SHELL_NAMES = new Set(["zsh", "bash", "sh", "fish", "dash", "ksh", "tcsh", "csh", "login", "-zsh", "-bash", "-sh", "-fish"]);

export function stripAnsi(text) {
  if (!text) return "";
  return String(text)
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "")
    .replace(/\x1bP[^\x1b]*\x1b\\/g, "")
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b[@-Z\\-_]/g, "")
    .replace(/\r/g, "");
}

export function shortenPath(p, cwd = null) {
  if (!p) return "";
  const str = String(p);
  if (cwd && str.startsWith(cwd + "/")) return str.slice(cwd.length + 1);
  const h = home();
  if (h && str === h) return "~";
  if (h && str.startsWith(h + "/")) return "~" + str.slice(h.length);
  return str;
}

export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "";
  const totalSec = Math.floor(ms / 1000);
  if (totalSec < 60) return `${totalSec} sn`;
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (min < 60) return sec > 0 ? `${min} dk ${sec} sn` : `${min} dk`;
  const hr = Math.floor(min / 60);
  const remMin = min % 60;
  return remMin > 0 ? `${hr} sa ${remMin} dk` : `${hr} sa`;
}

export function formatClock(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function splitRemote(terminal) {
  if (!terminal || typeof terminal !== "string") return { machine: null, bare: null };
  const idx = terminal.indexOf("/");
  if (idx > 0) return { machine: terminal.slice(0, idx), bare: terminal.slice(idx + 1) };
  return { machine: null, bare: terminal };
}

function safeJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

function truncateText(str, max = 140) {
  if (!str) return "";
  const clean = String(str).replace(/\s+/g, " ").trim();
  return clean.length > max ? clean.slice(0, max - 1) + "…" : clean;
}

function baseName(cmd) {
  if (!cmd) return "";
  const first = String(cmd).trim().split(/\s+/)[0] || "";
  const slash = first.lastIndexOf("/");
  return slash >= 0 ? first.slice(slash + 1) : first;
}

// ---------------------------------------------------------------------------
// 1. Herdr durumu, alt ajanlar ve tüm çalışan terminaller
// ---------------------------------------------------------------------------
export async function collectHerdrState(terminal) {
  const result = {
    detail: null,
    pid: null,
    statusMs: null,
    argv: [],
    report: null,
    subagents: [],
    allActive: [],
  };

  const [getRes, lsRes] = await Promise.all([
    terminal ? hc(["get", terminal, "--json"]).catch(() => null) : Promise.resolve(null),
    hc(["ls", "--all", "--json"]).catch(() => null),
  ]);

  if (getRes?.code === 0 && getRes.stdout) {
    const g = safeJson(getRes.stdout);
    if (g && typeof g === "object") {
      result.detail = g;
      const pidCand = g.pid ?? g.child_pid ?? g.shell_pid ?? g.process_id ?? g.pty_pid ?? null;
      if (Number.isFinite(Number(pidCand)) && Number(pidCand) > 0) result.pid = Number(pidCand);
      if (Number.isFinite(Number(g.status_ms))) result.statusMs = Number(g.status_ms);
      if (Array.isArray(g.argv)) result.argv = g.argv;
      result.report = g.report ?? g.status ?? null;
    }
  }

  let allTerms = [];
  if (lsRes?.code === 0 && lsRes.stdout) {
    const parsed = safeJson(lsRes.stdout);
    if (Array.isArray(parsed?.terminals)) allTerms = parsed.terminals;
    else if (Array.isArray(parsed)) allTerms = parsed;
  }
  if (!allTerms.length) {
    try { allTerms = terminals() ?? []; } catch { allTerms = []; }
  }

  // `terminals()` içindeki canlı report/parent bilgilerini birleştir
  const liveMap = new Map();
  try {
    for (const t of terminals() ?? []) {
      if (t?.address) liveMap.set(t.address, t);
    }
  } catch {}

  const paneByTerm = new Map();
  try {
    for (const p of panes() ?? []) {
      if (p?.terminal) paneByTerm.set(p.terminal, p);
    }
  } catch {}

  const agentByAddr = new Map();
  try {
    for (const a of agents() ?? []) {
      if (a?.address) agentByAddr.set(a.address, a);
    }
  } catch {}

  if (terminal) {
    const ownLive = liveMap.get(terminal);
    if (!result.report && ownLive?.report) result.report = ownLive.report;
    if (!result.argv.length && Array.isArray(ownLive?.argv)) result.argv = ownLive.argv;
    if (!result.statusMs) {
      const ag = agentByAddr.get(terminal);
      if (ag?.since) result.statusMs = ag.since;
    }

    // Bu terminale bağlı tüm alt ajanlar / alt terminaller (zincirleme dahil)
    const family = new Set([terminal]);
    const { bare } = splitRemote(terminal);
    if (bare) family.add(bare);

    let added = true;
    const picked = new Set();
    while (added) {
      added = false;
      for (const t of allTerms) {
        const addr = t?.address;
        if (!addr || picked.has(addr) || addr === terminal) continue;
        const parent = t.parent ?? liveMap.get(addr)?.parent ?? null;
        if (parent && family.has(parent)) {
          picked.add(addr);
          family.add(addr);
          const b = splitRemote(addr).bare;
          if (b) family.add(b);
          added = true;
        }
      }
    }

    const now = Date.now();
    for (const t of allTerms) {
      if (!picked.has(t.address)) continue;
      const live = liveMap.get(t.address);
      const state = t.state ?? "live";
      const endedAt = Number(t.finished_at ?? t.ended_at ?? 0);
      if (state === "finished" && endedAt > 0 && now - endedAt > RECENT_FINISHED_MS) continue;
      const ag = agentByAddr.get(t.address);
      const st = state === "finished"
        ? ((t.exit_code ?? 0) > 0 ? "error" : "done")
        : (t.status ?? live?.status ?? ag?.status ?? "working");
      result.subagents.push({
        address: t.address,
        name: t.name || live?.name || t.agent || t.address,
        status: st,
        state,
        exitCode: t.exit_code ?? null,
        argv: Array.isArray(t.argv) ? t.argv : (Array.isArray(live?.argv) ? live.argv : []),
        cwd: t.cwd ?? live?.cwd ?? null,
        since: ag?.since ?? t.status_ms ?? t.started_ms ?? null,
        hasPane: paneByTerm.has(t.address),
      });
    }
    result.subagents.sort((a, b) => {
      const rank = (s) => (s === "blocked" ? 0 : s === "working" ? 1 : s === "error" ? 2 : 3);
      return rank(a.status) - rank(b.status);
    });
  }

  // Tüm çalışan / onay bekleyen ajanlar (genel görünüm sekmesi için)
  const seenActive = new Set();
  for (const a of agents() ?? []) {
    if (a.status !== "working" && a.status !== "blocked") continue;
    seenActive.add(a.address);
    const p = paneByTerm.get(a.address);
    result.allActive.push({
      address: a.address,
      pane: a.pane ?? p?.pane ?? null,
      name: a.pane_name || a.program?.name || a.title || a.address,
      spaceName: a.space_name || "",
      tabName: a.tab_name || "",
      status: a.status,
      since: a.since ?? null,
      cwd: p?.cwd ?? null,
      app: a.app ?? p?.app ?? null,
      isCurrent: a.address === terminal,
      isSub: Boolean(liveMap.get(a.address)?.parent),
    });
  }
  for (const t of allTerms) {
    if (!t?.address || seenActive.has(t.address) || t.state !== "live") continue;
    if (t.status !== "working" && t.status !== "blocked") continue;
    const p = paneByTerm.get(t.address);
    result.allActive.push({
      address: t.address,
      pane: p?.pane ?? null,
      name: t.name || t.agent || t.address,
      spaceName: "",
      tabName: t.parent ? `Alt ajan (${t.parent})` : "Arka plan",
      status: t.status,
      since: t.status_ms ?? null,
      cwd: t.cwd ?? p?.cwd ?? null,
      app: t.agent ?? null,
      isCurrent: t.address === terminal,
      isSub: Boolean(t.parent),
    });
  }
  result.allActive.sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    if (a.status !== b.status) return a.status === "blocked" ? -1 : 1;
    return (a.since ?? 0) - (b.since ?? 0);
  });

  return result;
}

// ---------------------------------------------------------------------------
// 2. Canlı İşletim Sistemi Süreç Ağacı
// ---------------------------------------------------------------------------
const POSIX_PS_SCRIPT = `
ROOT_PID="$1"
TERM_ID="$2"
if [ -z "$ROOT_PID" ] && [ -n "$TERM_ID" ]; then
  if [ -d /proc ]; then
    for f in /proc/[0-9]*/environ; do
      [ -r "$f" ] || continue
      if tr '\\0' '\\n' < "$f" 2>/dev/null | grep -qx "HC_TERMINAL_ID=$TERM_ID"; then
        p="\${f#/proc/}"
        p="\${p%/environ}"
        ROOT_PID="\${ROOT_PID:+$ROOT_PID,}$p"
      fi
    done
  else
    ROOT_PID="$(ps eww -axo pid=,args= 2>/dev/null | awk -v needle="HC_TERMINAL_ID=$TERM_ID" 'index($0, needle) > 0 { print $1 }' | paste -sd, -)"
  fi
fi
printf '__ROOT__=%s\\n' "$ROOT_PID"
ps -axo pid=,ppid=,pcpu=,pmem=,etime=,stat=,args= 2>/dev/null
`;

const WIN_PS_SCRIPT = `
param([int]$RootPid)
if ($RootPid -le 0) { exit 0 }
$all = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine,WorkingSetSize,CreationDate
$byParent = @{}
foreach ($p in $all) {
  $k = [int]$p.ParentProcessId
  if (-not $byParent.ContainsKey($k)) { $byParent[$k] = @() }
  $byParent[$k] += $p
}
$byId = @{}
foreach ($p in $all) { $byId[[int]$p.ProcessId] = $p }
$out = @()
function Walk([int]$id, [int]$depth) {
  if (-not $byId.ContainsKey($id)) { return }
  $p = $byId[$id]
  $out += [pscustomobject]@{
    pid = [int]$p.ProcessId
    ppid = [int]$p.ParentProcessId
    depth = $depth
    name = [string]$p.Name
    cmd = [string]$p.CommandLine
    memMb = [math]::Round(($p.WorkingSetSize / 1MB), 1)
  }
  if ($byParent.ContainsKey($id)) {
    foreach ($c in $byParent[$id]) { Walk ([int]$c.ProcessId) ($depth + 1) }
  }
}
Walk $RootPid 0
$out | ConvertTo-Json -Compress
`;

export function parsePsTable(stdout, hintRootPid) {
  const lines = String(stdout || "").split("\n");
  let rootList = [];
  if (Number.isFinite(hintRootPid) && hintRootPid > 0) rootList.push(hintRootPid);

  const byPid = new Map();
  const children = new Map();

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("__ROOT__=")) {
      const vals = line.slice(9).split(",").map((v) => Number(v.trim())).filter((n) => Number.isFinite(n) && n > 0);
      for (const v of vals) if (!rootList.includes(v)) rootList.push(v);
      continue;
    }
    const m = /^(\d+)\s+(\d+)\s+([0-9.,]+)\s+([0-9.,]+)\s+(\S+)\s+(\S+)\s+([\s\S]+)$/.exec(line);
    if (!m) continue;
    const pid = Number(m[1]);
    const ppid = Number(m[2]);
    const cpu = Number(m[3].replace(",", ".")) || 0;
    const mem = Number(m[4].replace(",", ".")) || 0;
    const etime = m[5];
    const stat = m[6];
    const args = m[7].trim();
    // Kendi ps/sh yoklama sürecimizi gizle
    if (args.includes("HC_TERMINAL_ID=") || args.includes("__ROOT__=") || /^ps\s+(-axo|eww)/.test(args)) continue;
    const item = { pid, ppid, cpu, mem, etime, stat, args, name: baseName(args) };
    byPid.set(pid, item);
    if (!children.has(ppid)) children.set(ppid, []);
    children.get(ppid).push(pid);
  }

  if (!rootList.length) return { rootPid: null, items: [] };

  // Kök PID'lerden sadece en üsttekileri seç (biri diğerinin alt süreciyse tekrarlama)
  const rootSet = new Set(rootList);
  const topRoots = rootList.filter((pid) => {
    let cur = byPid.get(pid);
    let guard = 0;
    while (cur && guard++ < 32) {
      if (rootSet.has(cur.ppid) && cur.ppid !== pid) return false;
      cur = byPid.get(cur.ppid);
    }
    return byPid.has(pid);
  });

  const roots = topRoots.length ? topRoots : rootList.filter((p) => byPid.has(p));
  const visited = new Set();
  const items = [];

  const walk = (pid, depth) => {
    if (visited.has(pid) || depth > 12) return;
    const proc = byPid.get(pid);
    if (!proc) return;
    visited.add(pid);
    const isShell = SHELL_NAMES.has(proc.name.toLowerCase());
    items.push({
      pid: proc.pid,
      ppid: proc.ppid,
      depth,
      name: proc.name,
      cmd: proc.args,
      cpu: proc.cpu,
      mem: proc.mem,
      etime: proc.etime,
      stat: proc.stat,
      isShell,
      isRunning: proc.stat.includes("R") || proc.cpu >= 0.5,
    });
    const kids = (children.get(pid) ?? []).slice().sort((a, b) => a - b);
    for (const k of kids) walk(k, depth + 1);
  };

  for (const r of roots) walk(r, 0);

  return { rootPid: roots[0] ?? null, items };
}

export async function collectProcesses({ pid, terminal, on }) {
  const platform = herdrWindow()?.platform ?? "macos";
  const { bare } = splitRemote(terminal);

  if (platform === "windows" && !on) {
    if (!pid) return { rootPid: null, items: [], error: null };
    try {
      const res = await exec("powershell.exe", ["-NoProfile", "-Command", WIN_PS_SCRIPT, String(pid)], { timeout: 4000 });
      if (res.code !== 0 || !res.stdout?.trim()) return { rootPid: pid, items: [], error: null };
      const raw = safeJson(res.stdout.trim());
      const arr = Array.isArray(raw) ? raw : raw ? [raw] : [];
      return {
        rootPid: pid,
        items: arr.map((p) => ({
          pid: p.pid,
          ppid: p.ppid,
          depth: p.depth ?? 0,
          name: p.name || "",
          cmd: p.cmd || p.name || "",
          cpu: 0,
          mem: p.memMb ?? 0,
          memUnit: "MB",
          etime: "",
          stat: "",
          isShell: /^(pwsh|powershell|cmd|bash|zsh)(\.exe)?$/i.test(p.name || ""),
          isRunning: false,
        })),
        error: null,
      };
    } catch (err) {
      return { rootPid: pid, items: [], error: String(err?.message ?? err) };
    }
  }

  try {
    const res = await exec(
      "sh",
      ["-c", POSIX_PS_SCRIPT, "sh", pid ? String(pid) : "", bare || ""],
      { on, timeout: 4000 }
    );
    if (res.code !== 0) return { rootPid: pid ?? null, items: [], error: null };
    return { ...parsePsTable(res.stdout, pid), error: null };
  } catch (err) {
    return { rootPid: pid ?? null, items: [], error: String(err?.message ?? err) };
  }
}

// ---------------------------------------------------------------------------
// 3. Oturum JSONL Araç Akışı (Claude Code + Codex CLI)
// ---------------------------------------------------------------------------
const SESSION_TAIL_SCRIPT = `
CWD="$1"
APP="$2"
BYTES="$3"

find_claude() {
  [ -d "$HOME/.claude/projects" ] || return 1
  enc1="$(printf '%s' "$CWD" | sed 's|[^a-zA-Z0-9-]|-|g')"
  enc2="$(printf '%s' "$CWD" | sed 's|[/_ .]|-|g')"
  for dir in "$HOME/.claude/projects/$enc1" "$HOME/.claude/projects/$enc2"; do
    if [ -d "$dir" ]; then
      newest="$(ls -t "$dir"/*.jsonl 2>/dev/null | head -n 1)"
      if [ -n "$newest" ] && [ -r "$newest" ]; then
        printf '__SOURCE__=claude\\n__FILE__=%s\\n' "$newest"
        tail -c "$BYTES" "$newest" 2>/dev/null
        return 0
      fi
    fi
  done
  return 1
}

find_codex() {
  [ -d "$HOME/.codex/sessions" ] || return 1
  today="$(date +%Y/%m/%d 2>/dev/null)"
  yest="$(date -v-1d +%Y/%m/%d 2>/dev/null || date -d yesterday +%Y/%m/%d 2>/dev/null || true)"
  for sub in "$today" "$yest"; do
    [ -n "$sub" ] || continue
    dir="$HOME/.codex/sessions/$sub"
    [ -d "$dir" ] || continue
    for f in $(ls -t "$dir"/*.jsonl 2>/dev/null | head -n 10); do
      [ -r "$f" ] || continue
      if head -n 4 "$f" 2>/dev/null | grep -Fq "$CWD"; then
        printf '__SOURCE__=codex\\n__FILE__=%s\\n' "$f"
        tail -c "$BYTES" "$f" 2>/dev/null
        return 0
      fi
    done
  done
  return 1
}

case "$APP" in
  *codex*)
    find_codex || find_claude || true
    ;;
  *claude*)
    find_claude || find_codex || true
    ;;
  *)
    find_claude || find_codex || true
    ;;
esac
`;

function toolCategory(name) {
  const n = String(name || "").toLowerCase();
  if (n.startsWith("mcp__") || n.includes("mcp")) return "mcp";
  if (n === "bash" || n.includes("exec") || n.includes("shell") || n.includes("command")) return "bash";
  if (n === "agent" || n === "task" || n.includes("subagent")) return "agent";
  if (n === "edit" || n === "multiedit" || n === "write" || n.includes("patch")) return "edit";
  if (n === "read" || n === "grep" || n === "glob" || n === "ls" || n.includes("search") || n.includes("find")) return "read";
  if (n.includes("web")) return "web";
  return "other";
}

function prettyToolName(name) {
  if (!name) return "İşlem";
  if (TOOL_LABELS[name]) return TOOL_LABELS[name];
  if (name.startsWith("mcp__")) {
    const parts = name.split("__").slice(1);
    return `MCP · ${parts.join(" / ")}`;
  }
  return name;
}

function summarizeToolInput(name, input, cwd) {
  if (!input) return "";
  if (typeof input === "string") return truncateText(input, 130);
  if (typeof input !== "object") return truncateText(String(input), 130);

  const file = input.file_path ?? input.path ?? input.notebook_path ?? null;
  if (file) {
    const rel = shortenPath(file, cwd);
    if (input.pattern) return `${input.pattern} · ${rel}`;
    return truncateText(rel, 130);
  }
  if (input.command || input.cmd) return truncateText(input.command ?? input.cmd, 130);
  if (input.description) return truncateText(input.description, 130);
  if (input.prompt) return truncateText(input.prompt, 130);
  if (input.pattern) return truncateText(input.pattern, 130);
  if (input.query) return truncateText(input.query, 130);
  if (input.url) return truncateText(input.url, 130);
  if (input.explanation) return truncateText(input.explanation, 130);

  const keys = Object.keys(input).filter((k) => input[k] !== undefined && input[k] !== null);
  if (!keys.length) return "";
  const first = input[keys[0]];
  const val = typeof first === "string" ? first : JSON.stringify(first);
  return truncateText(`${keys[0]}: ${val}`, 130);
}

function formatDetail(input) {
  if (!input) return "";
  if (typeof input === "string") return input.slice(0, 600);
  try {
    if (input.command || input.cmd) return String(input.command ?? input.cmd).slice(0, 600);
    return JSON.stringify(input, null, 2).slice(0, 600);
  } catch {
    return "";
  }
}

export function parseClaudeJsonl(rawText, cwd) {
  const lines = String(rawText || "").split("\n");
  const stepsById = new Map();
  const order = [];
  let latestThinking = "";
  let latestText = "";
  let latestTs = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    const obj = safeJson(trimmed);
    if (!obj || typeof obj !== "object") continue;
    const ts = obj.timestamp ? Date.parse(obj.timestamp) : 0;
    if (ts > latestTs) latestTs = ts;

    const blocks = Array.isArray(obj.message?.content) ? obj.message.content : [];
    for (const b of blocks) {
      if (!b || typeof b !== "object") continue;
      if (b.type === "tool_use" && b.id) {
        const step = {
          id: b.id,
          tool: b.name || "Araç",
          label: prettyToolName(b.name),
          category: toolCategory(b.name),
          summary: summarizeToolInput(b.name, b.input, cwd),
          detail: formatDetail(b.input),
          status: "running",
          ts: ts || Date.now(),
          source: "claude",
        };
        if (!stepsById.has(b.id)) order.push(b.id);
        stepsById.set(b.id, step);
      } else if (b.type === "tool_result" && b.tool_use_id) {
        const existing = stepsById.get(b.tool_use_id);
        if (existing) {
          existing.status = b.is_error ? "error" : "done";
          existing.doneTs = ts || Date.now();
        }
      } else if (b.type === "thinking" && b.thinking) {
        latestThinking = truncateText(b.thinking, 180);
      } else if (b.type === "text" && b.text && obj.type === "assistant") {
        latestText = truncateText(b.text, 180);
      }
    }
  }

  const steps = order.map((id) => stepsById.get(id)).filter(Boolean).slice(-30).reverse();
  return { steps, latestThinking, latestText, latestTs };
}

export function parseCodexJsonl(rawText, cwd) {
  const lines = String(rawText || "").split("\n");
  const stepsById = new Map();
  const order = [];
  let latestThinking = "";
  let latestText = "";
  let latestTs = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    const obj = safeJson(trimmed);
    if (!obj || typeof obj !== "object") continue;
    const ts = obj.timestamp ? Date.parse(obj.timestamp) : 0;
    if (ts > latestTs) latestTs = ts;

    const p = obj.payload;
    if (!p || typeof p !== "object") continue;

    if (obj.type === "response_item" && (p.type === "function_call" || p.type === "custom_tool_call")) {
      const id = p.call_id || p.id || `codex-${order.length}`;
      const rawArgs = p.arguments ?? p.input ?? "";
      const parsedArgs = typeof rawArgs === "string" ? (safeJson(rawArgs) ?? rawArgs) : rawArgs;
      const step = {
        id,
        tool: p.name || "Komut",
        label: prettyToolName(p.name),
        category: toolCategory(p.name),
        summary: summarizeToolInput(p.name, parsedArgs, cwd),
        detail: formatDetail(parsedArgs),
        status: "running",
        ts: ts || Date.now(),
        source: "codex",
      };
      if (!stepsById.has(id)) order.push(id);
      stepsById.set(id, step);
    } else if (obj.type === "response_item" && (p.type === "function_call_output" || p.type === "custom_tool_call_output")) {
      const id = p.call_id || p.id;
      const existing = id ? stepsById.get(id) : null;
      if (existing) {
        const out = String(p.output ?? "");
        const failed = /exit code:\s*[1-9]|"exit_code":\s*[1-9]/i.test(out);
        existing.status = failed ? "error" : "done";
        existing.doneTs = ts || Date.now();
      }
    } else if (obj.type === "event_msg" && p.type === "agent_reasoning" && p.text) {
      latestThinking = truncateText(p.text, 180);
    } else if (obj.type === "event_msg" && p.type === "agent_message" && p.message) {
      latestText = truncateText(p.message, 180);
    }
  }

  const steps = order.map((id) => stepsById.get(id)).filter(Boolean).slice(-30).reverse();
  return { steps, latestThinking, latestText, latestTs };
}

export async function collectTimeline({ cwd, app, programKey, on }) {
  const empty = { source: null, file: null, steps: [], latestThinking: "", latestText: "", latestTs: 0 };
  if (!cwd) return empty;
  const platform = herdrWindow()?.platform ?? "macos";
  if (platform === "windows" && !on) return empty;

  const hint = `${app || ""} ${programKey || ""}`.toLowerCase();
  try {
    const res = await exec("sh", ["-c", SESSION_TAIL_SCRIPT, "sh", cwd, hint, String(TAIL_BYTES)], { on, timeout: 4000 });
    if (res.code !== 0 || !res.stdout) return empty;
    const text = res.stdout;
    const srcMatch = /^__SOURCE__=(\S+)/m.exec(text);
    const fileMatch = /^__FILE__=(.+)$/m.exec(text);
    if (!srcMatch) return empty;
    const source = srcMatch[1];
    const file = fileMatch ? fileMatch[1].trim() : null;
    const bodyStart = fileMatch ? text.indexOf("\n", fileMatch.index) + 1 : 0;
    const body = bodyStart > 0 ? text.slice(bodyStart) : text;
    const parsed = source === "codex" ? parseCodexJsonl(body, cwd) : parseClaudeJsonl(body, cwd);
    return { source, file, ...parsed };
  } catch {
    return empty;
  }
}

// ---------------------------------------------------------------------------
// 4. Canlı Terminal Ekranı (terminalRows + hc read fallback)
// ---------------------------------------------------------------------------
const SPINNER_LINE_RE = /^[\s]*([⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏◐◓◑◒✳✶✽✻✢●•❯›▶]|Running|Thinking|Searching|Reading|Editing|Writing|Executing|Building|Testing|Çalışıyor)/i;
const TOOL_BANNER_RE = /^[\s]*[●•▸▹◆◇]\s*(Read|Edit|Write|Bash|Grep|Glob|Agent|Task|Search|Ran|Explored|Edited|Updated|Created|MCP|WebSearch|WebFetch|Skill)\b(.*)$/i;

export function extractScreenHighlights(lines) {
  let headline = "";
  const detectedSteps = [];

  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line) continue;
    // Dekoratif ayırıcı çizgileri atla
    if (/^[─━═\-─_·•│┃╭╮╰╯┌┐└┘├┤┬┴┼\s]+$/.test(line)) continue;
    if (!headline && SPINNER_LINE_RE.test(line)) {
      headline = truncateText(line, 120);
    }
    const m = TOOL_BANNER_RE.exec(line);
    if (m && detectedSteps.length < 12) {
      const tool = m[1];
      const rest = (m[2] || "").replace(/^\s*[:(]\s*/, "").replace(/\)\s*$/, "").trim();
      detectedSteps.push({
        id: `screen-${i}`,
        tool,
        label: prettyToolName(tool),
        category: toolCategory(tool),
        summary: truncateText(rest || line, 120),
        detail: line,
        status: i >= lines.length - 4 ? "running" : "done",
        ts: 0,
        source: "terminal",
      });
    }
  }

  if (!headline) {
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (!line || /^[─━═\-─_·•│┃╭╮╰╯┌┐└┘\s]+$/.test(line)) continue;
      if (/^(bypass permissions|shift\+tab|ctrl\+|esc to|\? for shortcuts)/i.test(line)) continue;
      headline = truncateText(line, 120);
      break;
    }
  }

  return { headline, detectedSteps };
}

function readAttachedRows(terminal) {
  try {
    const probe = terminalRows(terminal, 0, 1);
    if (!probe || !probe.total) return null;
    const from = Math.max(0, probe.total - SCREEN_ROWS);
    const count = Math.min(SCREEN_ROWS, probe.total - from);
    const chunk = terminalRows(terminal, from, count);
    if (!chunk?.rows?.length) return null;

    const joined = [];
    let current = "";
    for (const row of chunk.rows) {
      const text = (row.cells ?? []).map((c) => c.text || " ").join("").replace(/\s+$/, "");
      current += text;
      if (!row.wrapped) {
        joined.push(current);
        current = "";
      }
    }
    if (current) joined.push(current);
    while (joined.length && !joined[joined.length - 1].trim()) joined.pop();
    return joined;
  } catch {
    return null;
  }
}

export async function collectScreen(terminal) {
  if (!terminal) return { lines: [], headline: "", detectedSteps: [] };
  let lines = readAttachedRows(terminal);
  if (!lines) {
    try {
      const res = await hc(["read", terminal, "--lines", String(SCREEN_ROWS)]);
      if (res?.code === 0 && res.stdout) {
        lines = stripAnsi(res.stdout).split("\n");
        while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
      }
    } catch {}
  }
  lines = (lines ?? []).slice(-SCREEN_ROWS);
  const { headline, detectedSteps } = extractScreenHighlights(lines);
  return { lines, headline, detectedSteps };
}

// ---------------------------------------------------------------------------
// 5. Tüm verileri tek seferde topla
// ---------------------------------------------------------------------------
export async function inspectPane({ terminal, cwd, app, programKey }) {
  const { machine } = splitRemote(terminal);
  const herdrState = await collectHerdrState(terminal);
  const effectiveCwd = cwd || herdrState.detail?.cwd || null;

  const [procs, timeline, screen] = await Promise.all([
    collectProcesses({ pid: herdrState.pid, terminal, on: machine }),
    collectTimeline({ cwd: effectiveCwd, app, programKey, on: machine }),
    collectScreen(terminal),
  ]);

  // Eğer oturum JSONL akışı boşsa ama terminal ekranından araç satırları yakalandıysa onları kullan
  const steps = timeline.steps.length ? timeline.steps : screen.detectedSteps;
  const activeTools = steps.filter((s) => s.status === "running");
  const activeProcs = procs.items.filter((p) => !p.isShell);

  return {
    updatedAt: Date.now(),
    cwd: effectiveCwd,
    machine,
    herdr: herdrState,
    processes: procs,
    activeProcs,
    timeline: {
      ...timeline,
      steps,
      activeTools,
    },
    screen,
  };
}
