// Sero Panel (sero-pane):
// 1) Türkçe panel başlığı (Herdr'in yerleşik `pane` başlığının SeroDr karşılığı)
// 2) Dönen çalışma simgesine (veya durum rozetine) tıklayınca açılan canlı Arka Plan İşlem İzleyici:
//    - Ajan araç / adım akışı (Claude Code, Codex, canlı terminal çıkarımı)
//    - Alt ajanlar ve arka plan terminalleri (önizleme / odaklan / kes)
//    - Gerçek işletim sistemi süreç ağacı (PID, CPU, RAM, süre, tam komut)
//    - Canlı terminal çıktı kuyruğu
//    - Popup olarak açılır, tek tıkla sürüklenebilir canlı pencereye sabitlenebilir.

import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  panes,
  agents,
  props,
  run,
  theme,
  home,
  layout,
  openOverlay,
  closeOverlay,
  hc,
  notify,
  checking,
  window as herdrWindow,
  settings,
  shared,
  setShared,
} from "herdr";
import {
  inspectPane,
  shortenPath,
  formatDuration,
  formatClock,
} from "./inspector.js";
import { MONO, fill, onFill, chip } from "./lisa.js";

// Lisa look when the theme carries Lisa fills (lisa-day / lisa-dusk).
const isLisa = (t) => Boolean(t.fill_1);

const ICONS = "mods/sero-pane/icons";
const POLL_MS = 2000;
const TICK_MS = 1000;
const R = 6;
const MONO_FONT = "Menlo";

const STATUS_META = {
  working: { label: "Çalışıyor", color: "working" },
  blocked: { label: "Onay bekliyor", color: "blocked" },
  done: { label: "Tamamlandı", color: "done" },
  idle: { label: "Boşta", color: "idle" },
  error: { label: "Hata", color: "ansi1" },
};

const CAT_BADGE = {
  bash: { tag: "KOMUT", color: "working" },
  edit: { tag: "DÜZENLE", color: "accent" },
  read: { tag: "OKU", color: "ansi4" },
  agent: { tag: "ALT AJAN", color: "ansi5" },
  mcp: { tag: "MCP", color: "done" },
  web: { tag: "WEB", color: "ansi6" },
  other: { tag: "ARAÇ", color: "muted" },
};

const stop = (_e, cx) => cx.stop_propagation();

// Görünür ilk sekme çerçevesini bul (alt/üst başlık konumunu takip eder).
function paneFrame(node) {
  if (!node || node.hidden) return null;
  if (node.content?.tab && node.content.pane) return node.content.pane;
  let children = node.children ?? [];
  if (node.type === "stack") {
    const visible = children.filter((child) => !child.hidden);
    children = [visible.find((child) => child.id === node.active) ?? visible[0]];
  }
  for (const child of children) {
    const frame = paneFrame(child);
    if (frame) return frame;
  }
  return null;
}

function programIcon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint
    ? svg(p.icon).size(size).flex_none().text_color(color)
    : image(p.icon).w(size).h(size).flex_none();
}

function folderLabel(cwd) {
  if (!cwd) return "";
  const h = home();
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

function bright(t) {
  return settings()?.dark === false ? t.foreground : (t.ansi15 ?? t.foreground);
}

function statusColor(t, st) {
  const key = STATUS_META[st]?.color;
  return (key && t[key]) || t.dim;
}

function statusDot(t, st, size = 11) {
  const color = statusColor(t, st);
  if (st === "working") {
    return svg(`${ICONS}/spinner.svg`).size(size).flex_none().text_color(color).spin(900);
  }
  if (st === "idle") {
    return div().size(Math.max(7, size - 3)).flex_none().rounded_full().border(1.5).border_color(color);
  }
  return div().size(Math.max(7, size - 3)).flex_none().rounded_full().bg(color);
}

function tintBg(hex, alpha = "20") {
  if (typeof hex === "string" && /^#[0-9a-fA-F]{6}$/.test(hex)) return `${hex}${alpha}`;
  return hex;
}

export default class SeroPane extends View {
  init(_props, cx) {
    this.hovered = false;
    const p = props() ?? {};
    this.mode = p.mode === "inspector" ? "inspector" : "header";
    if (this.mode !== "inspector") return;

    this.overlayKind = p.kind === "window" ? "window" : "popup";
    this.targetPane = p.pane ?? null;
    this.targetTerminal = p.terminal ?? null;
    this.initialCwd = p.cwd ?? null;
    this.initialApp = p.app ?? null;
    this.initialProgramKey = p.programKey ?? null;
    this.initialProgramName = p.programName ?? null;

    this.scope = p.scope === "all" || !this.targetTerminal ? "all" : "pane"; // "pane" | "all"
    this.tab = "summary"; // "summary" | "timeline" | "procs" | "output"
    this.paused = false;
    this.loading = false;
    this.data = null;
    this.expandedStep = null;
    this.expandedProc = null;
    this.confirmInterrupt = null; // { target, until }
    this.now = Date.now();

    if (checking()) return;
    if (this.overlayKind === "window" && p.overlay) {
      setShared("sero-pane.openOverlay", p.overlay);
    }

    this.refresh(cx);
    cx.timer.every(POLL_MS, (cx) => {
      if (this.paused || !herdrWindow()?.visible) return;
      this.refresh(cx);
    });
    cx.timer.every(TICK_MS, (cx) => {
      if (!herdrWindow()?.visible) return;
      this.now = Date.now();
      if (this.confirmInterrupt && this.now > this.confirmInterrupt.until) {
        this.confirmInterrupt = null;
      }
      cx.notify();
    });
  }

  close() {
    const id = props()?.overlay;
    if (id && shared("sero-pane.openOverlay") === id) {
      setShared("sero-pane.openOverlay", null);
    }
  }

  // ---- Panel Başlığı Yardımcıları ----
  me() {
    return panes().find((p) => p.pane === props()?.pane);
  }

  openInspector(p, name, kind = "popup") {
    if (!p?.terminal) return;
    const spec = {
      mod: "sero-pane",
      kind,
      width: kind === "window" ? 500 : 476,
      height: kind === "window" ? 560 : 520,
      props: {
        mode: "inspector",
        kind,
        pane: p.pane,
        terminal: p.terminal,
        cwd: p.cwd,
        app: p.app,
        programKey: p.program?.key ?? null,
        programName: name,
      },
    };
    if (kind === "window") spec.key = "sero-pane-inspector";
    openOverlay(spec);
  }

  headerButton(t, id, iconName, tip, onClick) {
    return div()
      .id(id)
      .p(3)
      .cursor_pointer()
      .text_color(t.dim)
      .tooltip(tip)
      .when(isLisa(t), (el) => el.p(2).rounded_full().border_3().border_color("#00000000")
        .hover((s) => s.bg(fill(t, 3)).border_color(t.border).text_color(onFill(t, 3))))
      .when(!isLisa(t), (el) => el.rounded(4).hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        onClick(cx);
      })
      .child(svg(`${ICONS}/${iconName}.svg`).size(14));
  }

  renderHeader(_cx) {
    const t = theme();
    const p = this.me();
    if (!p) return div();
    const name = p.name || ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || "kabuk";
    const pic = programIcon(p.program, 14, t.dim);
    const st = p.status;
    const pane = p.pane;
    const bottom = paneFrame(layout())?.header?.position === "bottom";
    const canInspect = Boolean(p.terminal);
    const lisa = isLisa(t);

    return h_flex()
      .id(`sero-pane-head-${pane}`)
      .size_full()
      .px(10)
      .gap(8)
      .items_center()
      .bg(lisa ? t.chrome : t.background)
      .when(bottom, (el) => lisa ? el.border_t_3() : el.border_t(1))
      .when(!bottom, (el) => lisa ? el.border_b_3() : el.border_b(1))
      .border_color(t.border)
      .text_size(12)
      .when(lisa, (el) => el.px(12))
      .on_hover((hovered, cx) => {
        this.hovered = hovered;
        cx.notify();
      })
      .on_click(() => run("pane.focus", { pane }))
      .when(Boolean(pic), (el) => el.child(pic))
      .child(div().flex_none().truncate().max_w(240).font_medium().text_color(t.foreground).when(lisa, (el) => el.text_size(13)).child(name))
      .child(div().flex_1().min_w(0).truncate().text_color(lisa ? t.muted : t.dim)
        .when(lisa, (el) => el.font_family(MONO).font_bold().text_size(11)).child(folderLabel(p.cwd)))
      .when(st === "working" && canInspect, (el) =>
        el.child(
          h_flex()
            .id(`sp-spin-${pane}`)
            .h(22)
            .px(5)
            .gap(4)
            .flex_none()
            .items_center()
            .justify_center()
            .rounded(5)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .tooltip("Arka plan işlemlerini gör (tıkla)")
            .on_mouse_down("left", stop)
            .on_click((_e, cx) => {
              cx.stop_propagation();
              this.openInspector(p, name, "popup");
            })
            .child(svg(`${ICONS}/spinner.svg`).size(12.5).flex_none().text_color(lisa ? t.foreground : t.working).spin(900))
        )
      )
      .when(st === "blocked" && canInspect && lisa, (el) =>
        el.child(chip(t, "Onay bekliyor", 1).id(`sp-blk-${pane}`).cursor_pointer().tooltip("Onay bekliyor · Ayrıntılar için tıkla")
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => { cx.stop_propagation(); this.openInspector(p, name, "popup"); }))
      )
      .when(st === "done" && canInspect && lisa, (el) =>
        el.child(chip(t, "Bitti", 4).id(`sp-done-${pane}`).cursor_pointer().tooltip("Tamamlandı · Son işlemleri gör")
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => { cx.stop_propagation(); this.openInspector(p, name, "popup"); }))
      )
      .when(st === "blocked" && canInspect && !lisa, (el) =>
        el.child(
          h_flex()
            .id(`sp-blk-${pane}`)
            .flex_none()
            .px(7)
            .h(19)
            .gap(4)
            .items_center()
            .rounded(5)
            .cursor_pointer()
            .bg(tintBg(t.blocked, "26"))
            .hover((s) => s.bg(tintBg(t.blocked, "3a")))
            .text_size(10.5)
            .font_semibold()
            .text_color(t.blocked)
            .tooltip("Onay bekliyor · Ayrıntılar için tıkla")
            .on_mouse_down("left", stop)
            .on_click((_e, cx) => {
              cx.stop_propagation();
              this.openInspector(p, name, "popup");
            })
            .child("Onay bekliyor")
        )
      )
      .when(st === "done" && canInspect && !lisa, (el) =>
        el.child(
          h_flex()
            .id(`sp-done-${pane}`)
            .size(20)
            .flex_none()
            .items_center()
            .justify_center()
            .rounded(5)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .tooltip("Tamamlandı · Son işlemleri gör")
            .on_mouse_down("left", stop)
            .on_click((_e, cx) => {
              cx.stop_propagation();
              this.openInspector(p, name, "popup");
            })
            .child(div().size(7).flex_none().rounded_full().bg(t.done))
        )
      )
      .when(this.hovered, (el) =>
        el
          .when(canInspect && st !== "working" && st !== "blocked", (e) =>
            e.child(this.headerButton(t, `sp-act-${pane}`, "activity", "Arka plan işlemlerini izle", () => this.openInspector(p, name, "popup")))
          )
          .child(this.headerButton(t, `sp-r-${pane}`, "split-right", "Sağa böl", () => run("pane.split", { direction: "right", pane })))
          .child(this.headerButton(t, `sp-d-${pane}`, "split-down", "Aşağı böl", () => run("pane.split", { direction: "down", pane })))
          .child(this.headerButton(t, `sp-z-${pane}`, p.zoomed ? "unzoom" : "zoom", p.zoomed ? "Küçült" : "Tam ekran büyüt", () => run("pane.zoom", { pane })))
          .child(this.headerButton(t, `sp-x-${pane}`, "close", "Paneli kapat", () => run("pane.close", { pane })))
      );
  }

  // ---- İzleyici (Inspector) Mantığı ----
  livePane() {
    const all = panes() ?? [];
    if (this.targetPane) {
      const byPane = all.find((p) => p.pane === this.targetPane);
      if (byPane) return byPane;
    }
    if (this.targetTerminal) {
      const byTerm = all.find((p) => p.terminal === this.targetTerminal);
      if (byTerm) return byTerm;
    }
    return null;
  }

  liveAgent() {
    if (!this.targetTerminal) return null;
    return (agents() ?? []).find((a) => a.address === this.targetTerminal) ?? null;
  }

  refresh(cx) {
    if (this.loading) return;
    const p = this.livePane();
    const terminal = p?.terminal ?? this.targetTerminal;
    const cwd = p?.cwd ?? this.initialCwd;
    const app = p?.app ?? this.initialApp;
    const programKey = p?.program?.key ?? this.initialProgramKey;
    const reqKey = `${terminal || ""}|${cwd || ""}`;
    this.reqKey = reqKey;
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const snap = await inspectPane({ terminal, cwd, app, programKey });
        if (this.reqKey === reqKey) this.data = snap;
      } catch (err) {
        console.warn("sero-pane izleyici hatası:", err);
      } finally {
        this.loading = false;
        this.now = Date.now();
        cx.notify();
      }
    });
  }

  switchTarget(item, cx) {
    this.targetPane = item.pane ?? null;
    this.targetTerminal = item.address;
    this.initialCwd = item.cwd ?? null;
    this.initialApp = item.app ?? null;
    this.initialProgramName = item.name ?? item.address;
    this.scope = "pane";
    this.tab = "summary";
    this.expandedStep = null;
    this.expandedProc = null;
    this.data = null;
    this.refresh(cx);
  }

  pinAsWindow() {
    const p = this.livePane();
    const id = props()?.overlay;
    const nextProps = {
      mode: "inspector",
      kind: "window",
      pane: p?.pane ?? this.targetPane,
      terminal: p?.terminal ?? this.targetTerminal,
      cwd: p?.cwd ?? this.initialCwd,
      app: p?.app ?? this.initialApp,
      programKey: p?.program?.key ?? this.initialProgramKey,
      programName: p?.name || p?.program?.name || this.initialProgramName,
    };
    if (id) closeOverlay(id);
    openOverlay({
      mod: "sero-pane",
      kind: "window",
      key: "sero-pane-inspector",
      width: 500,
      height: 560,
      props: nextProps,
    });
  }

  requestInterrupt(targetAddr, label, cx) {
    if (!targetAddr) return;
    const now = Date.now();
    if (this.confirmInterrupt?.target === targetAddr && now <= this.confirmInterrupt.until) {
      this.confirmInterrupt = null;
      cx.spawn(async (cx) => {
        try {
          await hc(["interrupt", targetAddr]);
          notify({ title: "Durdurma sinyali gönderildi", body: `${label} (${targetAddr}) · Ctrl+C`, level: "info", timeout: 2500 });
        } catch (err) {
          notify({ title: "Kesme başarısız", body: String(err?.message ?? err), level: "error", timeout: 3000 });
        }
        this.refresh(cx);
      });
      return;
    }
    this.confirmInterrupt = { target: targetAddr, until: now + 3500 };
    cx.notify();
  }

  // ---- İzleyici UI Parçaları ----
  iconBtn(t, id, iconName, tip, onClick, active = false) {
    const hi = bright(t);
    return div()
      .id(id)
      .size(26)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(R)
      .cursor_pointer()
      .when(active, (el) => el.bg(t.selected))
      .text_color(active ? hi : t.dim)
      .hover((s) => s.bg(t.hover).text_color(hi))
      .tooltip(tip)
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        onClick(cx);
      })
      .child(svg(`${ICONS}/${iconName}.svg`).size(13.5));
  }

  sectionCaption(t, iconName, title, count = null) {
    return h_flex()
      .px(2)
      .pt(6)
      .pb(4)
      .gap(6)
      .items_center()
      .child(svg(`${ICONS}/${iconName}.svg`).size(12).flex_none().text_color(t.dim))
      .child(div().text_size(11).font_semibold().text_color(t.muted).child(title))
      .when(count !== null, (el) =>
        el.child(
          div()
            .px(5)
            .py(1)
            .rounded(4)
            .bg(t.chrome)
            .text_size(10)
            .font_semibold()
            .text_color(t.dim)
            .child(String(count))
        )
      );
  }

  emptyCard(t, message) {
    return div()
      .px(12)
      .py(12)
      .rounded(R)
      .bg(t.background)
      .border(1)
      .border_color(t.border)
      .text_size(11.5)
      .text_color(t.dim)
      .child(message);
  }

  renderStepRow(t, step, idx, compact = false) {
    const cat = CAT_BADGE[step.category] ?? CAT_BADGE.other;
    const badgeColor = t[cat.color] ?? t.muted;
    const isExpanded = !compact && this.expandedStep === step.id;
    const isRunning = step.status === "running";
    const isError = step.status === "error";

    return v_flex()
      .id(`sp-step-${compact ? "c" : "f"}-${idx}-${step.id}`)
      .rounded(R)
      .border(1)
      .border_color(isRunning ? tintBg(t.working, "55") : t.border)
      .bg(isRunning ? tintBg(t.working, "12") : t.background)
      .overflow_hidden()
      .child(
        h_flex()
          .px(9)
          .py(7)
          .gap(7)
          .items_center()
          .when(!compact && Boolean(step.detail), (el) =>
            el
              .cursor_pointer()
              .hover((s) => s.bg(t.hover))
              .on_mouse_down("left", stop)
              .on_click((_e, cx) => {
                cx.stop_propagation();
                this.expandedStep = isExpanded ? null : step.id;
                cx.notify();
              })
          )
          .child(
            isRunning
              ? svg(`${ICONS}/spinner.svg`).size(12).flex_none().text_color(t.working).spin(900)
              : isError
                ? svg(`${ICONS}/alert.svg`).size(12.5).flex_none().text_color(t.ansi1 ?? t.blocked)
                : svg(`${ICONS}/check.svg`).size(12.5).flex_none().text_color(t.done)
          )
          .child(
            div()
              .flex_none()
              .px(5)
              .py(1)
              .rounded(4)
              .bg(tintBg(badgeColor, "22"))
              .text_size(9.5)
              .font_semibold()
              .text_color(badgeColor)
              .child(cat.tag)
          )
          .child(
            div()
              .flex_none()
              .text_size(11.5)
              .font_medium()
              .text_color(t.foreground)
              .child(step.label)
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_size(11)
              .text_color(t.dim)
              .child(step.summary || "")
          )
          .when(step.ts > 0, (el) =>
            el.child(div().flex_none().text_size(10).text_color(t.dim).child(formatClock(step.ts)))
          )
          .when(!compact && Boolean(step.detail), (el) =>
            el.child(svg(`${ICONS}/${isExpanded ? "chevron-down" : "chevron-right"}.svg`).size(12).flex_none().text_color(t.dim))
          )
      )
      .when(isExpanded && Boolean(step.detail), (el) =>
        el.child(
          div()
            .px(10)
            .py(8)
            .border_t(1)
            .border_color(t.border)
            .bg(t.chrome)
            .font_family(MONO_FONT)
            .text_size(10.5)
            .text_color(t.muted)
            .child(step.detail)
        )
      );
  }

  renderSubagentRow(t, sub, idx, cx) {
    const elapsed = sub.since ? formatDuration(this.now - sub.since) : "";
    const confirming = this.confirmInterrupt?.target === sub.address && this.now <= this.confirmInterrupt.until;
    const isLive = sub.state === "live";

    return h_flex()
      .id(`sp-sub-${idx}-${sub.address}`)
      .px(9)
      .py(7)
      .gap(8)
      .items_center()
      .rounded(R)
      .border(1)
      .border_color(sub.status === "blocked" ? tintBg(t.blocked, "66") : t.border)
      .bg(t.background)
      .child(statusDot(t, sub.status, 11))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(2)
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .child(div().flex_shrink(1).min_w(0).truncate().text_size(12).font_medium().text_color(t.foreground).child(sub.name))
              .child(div().flex_none().text_size(10).text_color(t.dim).child(sub.address))
              .when(Boolean(elapsed), (el) =>
                el.child(div().flex_none().text_size(10).text_color(t.dim).child(`· ${elapsed}`))
              )
          )
          .when(sub.argv?.length > 0, (el) =>
            el.child(
              div()
                .truncate()
                .font_family(MONO_FONT)
                .text_size(10.5)
                .text_color(t.dim)
                .child(sub.argv.join(" "))
            )
          )
      )
      .when(isLive, (el) =>
        el
          .child(
            this.iconBtn(t, `sp-sub-peek-${sub.address}`, "eye", "Önizle (peek)", () => {
              run("terminal.peek", { terminal: sub.address });
            })
          )
          .child(
            this.iconBtn(t, `sp-sub-go-${sub.address}`, "arrow-up-right", "Bu alt ajana odaklan", () => {
              run("agent.focus", { terminal: sub.address });
              if (this.overlayKind === "popup") closeOverlay(props().overlay);
            })
          )
          .child(
            h_flex()
              .id(`sp-sub-stop-${sub.address}`)
              .h(24)
              .px(confirming ? 7 : 5)
              .gap(4)
              .flex_none()
              .items_center()
              .justify_center()
              .rounded(R)
              .cursor_pointer()
              .when(confirming, (el) => el.bg(tintBg(t.ansi1 ?? t.blocked, "28")))
              .text_color(confirming ? (t.ansi1 ?? t.blocked) : t.dim)
              .hover((s) => s.bg(tintBg(t.ansi1 ?? t.blocked, "22")).text_color(t.ansi1 ?? t.blocked))
              .tooltip(confirming ? "Onaylamak için tekrar tıkla (Ctrl+C)" : "Alt ajanı kes (Ctrl+C)")
              .on_mouse_down("left", stop)
              .on_click((_e, cx) => {
                cx.stop_propagation();
                this.requestInterrupt(sub.address, sub.name, cx);
              })
              .child(svg(`${ICONS}/stop.svg`).size(12))
              .when(confirming, (e) => e.child(div().text_size(10).font_semibold().child("Kes?")))
          )
      );
  }

  renderProcRow(t, proc, idx) {
    const isExpanded = this.expandedProc === proc.pid;
    const indent = Math.min(proc.depth, 5) * 12;
    const prefix = proc.depth > 0 ? "└ " : "";
    const cpuText = proc.cpu > 0 ? `%${proc.cpu.toFixed(1)} CPU` : "";
    const memText = proc.mem > 0 ? (proc.memUnit ? `${proc.mem} ${proc.memUnit}` : `%${proc.mem.toFixed(1)} RAM`) : "";

    return v_flex()
      .id(`sp-proc-${idx}-${proc.pid}`)
      .rounded(R)
      .border(1)
      .border_color(proc.isRunning && !proc.isShell ? tintBg(t.working, "44") : t.border)
      .bg(t.background)
      .overflow_hidden()
      .child(
        h_flex()
          .pl(9 + indent)
          .pr(9)
          .py(6)
          .gap(7)
          .items_center()
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => {
            cx.stop_propagation();
            this.expandedProc = isExpanded ? null : proc.pid;
            cx.notify();
          })
          .child(
            div()
              .size(6.5)
              .flex_none()
              .rounded_full()
              .bg(proc.isShell ? t.dim : proc.isRunning ? t.working : t.done)
          )
          .child(
            div()
              .flex_none()
              .text_size(11.5)
              .font_medium()
              .text_color(proc.isShell ? t.dim : t.foreground)
              .child(`${prefix}${proc.name}`)
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .font_family(MONO_FONT)
              .text_size(10.5)
              .text_color(t.dim)
              .child(proc.cmd)
          )
          .when(Boolean(cpuText), (el) =>
            el.child(div().flex_none().text_size(10).font_medium().text_color(t.working).child(cpuText))
          )
          .when(Boolean(memText), (el) =>
            el.child(div().flex_none().text_size(10).text_color(t.dim).child(memText))
          )
          .when(Boolean(proc.etime), (el) =>
            el.child(div().flex_none().text_size(10).text_color(t.dim).child(proc.etime))
          )
      )
      .when(isExpanded, (el) =>
        el.child(
          v_flex()
            .px(10)
            .py(7)
            .gap(4)
            .border_t(1)
            .border_color(t.border)
            .bg(t.chrome)
            .child(
              h_flex()
                .gap(10)
                .text_size(10.5)
                .text_color(t.dim)
                .child(`PID: ${proc.pid}`)
                .child(`Üst PID: ${proc.ppid}`)
                .when(Boolean(proc.stat), (e) => e.child(`Durum: ${proc.stat}`))
            )
            .child(
              div()
                .font_family(MONO_FONT)
                .text_size(10.5)
                .text_color(t.muted)
                .child(proc.cmd)
            )
        )
      );
  }

  renderSummaryBody(t, cx) {
    const d = this.data;
    if (!d) {
      return h_flex()
        .py(28)
        .gap(8)
        .items_center()
        .justify_center()
        .text_size(12)
        .text_color(t.dim)
        .child(svg(`${ICONS}/spinner.svg`).size(14).text_color(t.working).spin(900))
        .child("Arka plan işlemleri taranıyor...");
    }

    const activeTools = d.timeline.activeTools ?? [];
    const recentTools = (d.timeline.steps ?? []).slice(0, 6);
    const subs = d.herdr.subagents ?? [];
    const activeProcs = (d.activeProcs ?? []).slice(0, 6);
    const headline = d.screen.headline || d.timeline.latestThinking || d.timeline.latestText || "";

    return v_flex()
      .gap(6)
      // Anlık durum özeti kartı
      .when(Boolean(headline), (el) =>
        el.child(
          h_flex()
            .px(10)
            .py(8)
            .gap(8)
            .items_center()
            .rounded(R)
            .bg(tintBg(t.accent, "16"))
            .border(1)
            .border_color(tintBg(t.accent, "40"))
            .child(svg(`${ICONS}/activity.svg`).size(13).flex_none().text_color(t.accent))
            .child(
              div()
                .flex_1()
                .min_w(0)
                .text_size(11.5)
                .text_color(t.foreground)
                .child(headline)
            )
        )
      )
      // Aktif / Son araç adımları
      .child(
        this.sectionCaption(
          t,
          "layers",
          activeTools.length ? "Şu An Çalışan Araçlar" : "Son Araç Adımları",
          activeTools.length || recentTools.length
        )
      )
      .when(recentTools.length === 0, (el) =>
        el.child(this.emptyCard(t, "Oturum kaydında henüz araç adımı görünmüyor. Canlı akışı görmek için 'Çıktı' sekmesine bakabilirsin."))
      )
      .when(recentTools.length > 0, (el) =>
        el.child(
          v_flex()
            .gap(4)
            .children((activeTools.length ? activeTools.concat(recentTools.filter((s) => s.status !== "running")).slice(0, 6) : recentTools).map((s, i) => this.renderStepRow(t, s, i, false)))
        )
      )
      // Alt ajanlar
      .when(subs.length > 0, (el) =>
        el
          .child(this.sectionCaption(t, "activity", "Bağlı Alt Ajanlar", subs.length))
          .child(v_flex().gap(4).children(subs.map((sub, i) => this.renderSubagentRow(t, sub, i, cx))))
      )
      // Çalışan sistem süreçleri
      .child(this.sectionCaption(t, "cpu", "Çalışan Alt Süreçler", activeProcs.length))
      .when(activeProcs.length === 0, (el) =>
        el.child(this.emptyCard(t, "Bu terminal altında kabuk dışında aktif alt süreç görünmüyor."))
      )
      .when(activeProcs.length > 0, (el) =>
        el.child(v_flex().gap(4).children(activeProcs.map((proc, i) => this.renderProcRow(t, proc, i))))
      );
  }

  renderTimelineBody(t) {
    const d = this.data;
    if (!d) return this.emptyCard(t, "Yükleniyor...");
    const steps = d.timeline.steps ?? [];
    const sourceLabel =
      d.timeline.source === "claude"
        ? "Kaynak: Claude Code oturum günlüğü"
        : d.timeline.source === "codex"
          ? "Kaynak: Codex oturum günlüğü"
          : steps.length
            ? "Kaynak: Canlı terminal ekranı"
            : "Oturum günlüğü bulunamadı";

    return v_flex()
      .gap(6)
      .child(
        h_flex()
          .px(2)
          .items_center()
          .justify_between()
          .text_size(10.5)
          .text_color(t.dim)
          .child(sourceLabel)
          .when(steps.length > 0, (el) => el.child(`${steps.length} adım`))
      )
      .when(steps.length === 0, (el) =>
        el.child(this.emptyCard(t, "Bu klasör için henüz araç çağrısı kaydı tespit edilmedi. Süreçler ve Çıktı sekmeleri tüm CLI'lar için her zaman aktiftir."))
      )
      .when(steps.length > 0, (el) =>
        el.child(v_flex().gap(5).children(steps.map((s, i) => this.renderStepRow(t, s, i, false))))
      );
  }

  renderProcsBody(t, cx) {
    const d = this.data;
    if (!d) return this.emptyCard(t, "Yükleniyor...");
    const items = d.processes?.items ?? [];
    const subs = d.herdr?.subagents ?? [];

    return v_flex()
      .gap(6)
      .when(subs.length > 0, (el) =>
        el
          .child(this.sectionCaption(t, "activity", "Herdr Alt Ajanları", subs.length))
          .child(v_flex().gap(4).children(subs.map((sub, i) => this.renderSubagentRow(t, sub, i, cx))))
      )
      .child(
        this.sectionCaption(
          t,
          "cpu",
          d.processes?.rootPid ? `Süreç Ağacı (Kök PID ${d.processes.rootPid})` : "Süreç Ağacı",
          items.length
        )
      )
      .when(Boolean(d.processes?.error), (el) =>
        el.child(this.emptyCard(t, `Süreç bilgisi okunamadı: ${d.processes.error}`))
      )
      .when(items.length === 0 && !d.processes?.error, (el) =>
        el.child(this.emptyCard(t, "Bu terminalin süreç ağacı bulunamadı."))
      )
      .when(items.length > 0, (el) =>
        el.child(v_flex().gap(4).children(items.map((proc, i) => this.renderProcRow(t, proc, i))))
      );
  }

  renderOutputBody(t) {
    const d = this.data;
    if (!d) return this.emptyCard(t, "Yükleniyor...");
    const lines = d.screen?.lines ?? [];
    if (!lines.length) {
      return this.emptyCard(t, "Terminal ekranında gösterilecek çıktı bulunamadı.");
    }
    return v_flex()
      .p(10)
      .gap(2)
      .rounded(R)
      .bg(t.background)
      .border(1)
      .border_color(t.border)
      .font_family(MONO_FONT)
      .text_size(10.5)
      .text_color(t.muted)
      .children(
        lines.map((line, i) =>
          div()
            .id(`sp-out-${i}`)
            .text_color(i >= lines.length - 3 ? t.foreground : t.muted)
            .child(line || " ")
        )
      );
  }

  renderAllActiveBody(t, cx) {
    const list = this.data?.herdr?.allActive ?? [];
    if (!list.length) {
      return this.emptyCard(t, "Şu an Herdr genelinde aktif çalışan veya onay bekleyen ajan yok.");
    }
    return v_flex()
      .gap(5)
      .children(
        list.map((item, idx) => {
          const elapsed = item.since ? formatDuration(this.now - item.since) : "";
          const place = [item.spaceName, item.tabName].filter(Boolean).join(" · ");
          return h_flex()
            .id(`sp-all-${idx}-${item.address}`)
            .px(10)
            .py(8)
            .gap(8)
            .items_center()
            .rounded(R)
            .border(1)
            .border_color(item.isCurrent ? t.accent : t.border)
            .bg(item.isCurrent ? tintBg(t.accent, "12") : t.background)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .on_mouse_down("left", stop)
            .on_click((_e, cx) => {
              cx.stop_propagation();
              this.switchTarget(item, cx);
            })
            .child(statusDot(t, item.status, 12))
            .child(
              v_flex()
                .flex_1()
                .min_w(0)
                .gap(2)
                .child(
                  h_flex()
                    .gap(6)
                    .items_center()
                    .child(div().flex_shrink(1).min_w(0).truncate().text_size(12).font_medium().text_color(t.foreground).child(item.name))
                    .when(item.isCurrent, (el) =>
                      el.child(
                        div()
                          .px(5)
                          .py(1)
                          .rounded(4)
                          .bg(tintBg(t.accent, "24"))
                          .text_size(9.5)
                          .font_semibold()
                          .text_color(t.accent)
                          .child("Bu panel")
                      )
                    )
                    .when(Boolean(elapsed), (el) =>
                      el.child(div().flex_none().text_size(10.5).text_color(t.dim).child(elapsed))
                    )
                )
                .child(
                  div()
                    .truncate()
                    .text_size(10.5)
                    .text_color(t.dim)
                    .child(place || shortenPath(item.cwd) || item.address)
                )
            )
            .child(
              this.iconBtn(t, `sp-all-go-${item.address}`, "arrow-up-right", "Bu panele git", () => {
                if (item.pane) run("pane.focus", { pane: item.pane });
                else run("agent.focus", { terminal: item.address });
                if (this.overlayKind === "popup") closeOverlay(props().overlay);
              })
            );
        })
      );
  }

  renderInspector(cx) {
    const t = theme();
    const hi = bright(t);
    const p = this.livePane();
    const ag = this.liveAgent();
    const status = p?.status ?? ag?.status ?? (this.data?.herdr?.detail?.state === "live" ? "idle" : null);
    const name = p?.name || p?.program?.name || ag?.program?.name || this.initialProgramName || this.targetTerminal || "Panel";
    const cwd = p?.cwd ?? this.data?.cwd ?? this.initialCwd;
    const branch = p?.branch ?? null;
    const since = this.data?.herdr?.statusMs ?? ag?.since ?? null;
    const elapsed = (status === "working" || status === "blocked") && since ? formatDuration(this.now - since) : "";
    const statusLabel = STATUS_META[status]?.label ?? "İzleniyor";

    const activeToolsCount = this.data?.timeline?.activeTools?.length ?? 0;
    const stepsCount = this.data?.timeline?.steps?.length ?? 0;
    const procsCount = this.data?.processes?.items?.length ?? 0;
    const subsCount = this.data?.herdr?.subagents?.length ?? 0;
    const allActiveCount = this.data?.herdr?.allActive?.length ?? 0;

    const confirmingOwn =
      this.confirmInterrupt?.target === this.targetTerminal && this.now <= this.confirmInterrupt.until;

    const tabBtn = (id, label, badge = null) => {
      const on = this.tab === id;
      return h_flex()
        .id(`sp-tab-${id}`)
        .h(26)
        .px(9)
        .gap(5)
        .items_center()
        .rounded(R)
        .cursor_pointer()
        .when(on, (el) => el.bg(t.selected))
        .text_color(on ? hi : t.muted)
        .hover((s) => s.bg(on ? t.selected : t.hover).text_color(hi))
        .text_size(11.5)
        .font_medium()
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => {
          cx.stop_propagation();
          this.tab = id;
          cx.notify();
        })
        .child(label)
        .when(badge !== null && badge > 0, (el) =>
          el.child(
            div()
              .px(4)
              .rounded(4)
              .bg(on ? tintBg(t.accent, "2c") : t.chrome)
              .text_size(9.5)
              .font_semibold()
              .text_color(on ? hi : t.dim)
              .child(String(badge))
          )
        );
    };

    const scopeBtn = (id, label) => {
      const on = this.scope === id;
      return h_flex()
        .id(`sp-scope-${id}`)
        .h(22)
        .px(8)
        .items_center()
        .rounded(5)
        .cursor_pointer()
        .when(on, (el) => el.bg(t.selected))
        .text_color(on ? hi : t.dim)
        .hover((s) => s.bg(on ? t.selected : t.hover).text_color(hi))
        .text_size(10.5)
        .font_medium()
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => {
          cx.stop_propagation();
          this.scope = id;
          cx.notify();
        })
        .child(label);
    };

    return v_flex()
      .id("sero-pane-inspector")
      .size_full()
      .bg(t.popover ?? t.surface)
      .text_color(t.foreground)
      // 1) Üst Başlık
      .child(
        h_flex()
          .px(12)
          .py(9)
          .gap(8)
          .flex_none()
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .bg(t.chrome)
          .child(statusDot(t, status || "idle", 13))
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .gap(1)
              .child(
                h_flex()
                  .gap(6)
                  .items_center()
                  .child(div().flex_shrink(1).min_w(0).truncate().text_size(13).font_semibold().text_color(hi).child(name))
                  .child(
                    div()
                      .flex_none()
                      .px(5)
                      .py(1)
                      .rounded(4)
                      .bg(tintBg(statusColor(t, status || "idle"), "24"))
                      .text_size(9.5)
                      .font_semibold()
                      .text_color(statusColor(t, status || "idle"))
                      .child(elapsed ? `${statusLabel} · ${elapsed}` : statusLabel)
                  )
              )
              .child(
                h_flex()
                  .gap(6)
                  .items_center()
                  .text_size(10.5)
                  .text_color(t.dim)
                  .when(Boolean(cwd), (el) => el.child(div().flex_shrink(1).min_w(0).truncate().child(folderLabel(cwd))))
                  .when(Boolean(branch), (el) => el.child(div().flex_none().text_color(t.accent).child(`⎇ ${branch}`)))
                  .when(Boolean(this.targetTerminal), (el) => el.child(div().flex_none().child(this.targetTerminal)))
              )
          )
          .child(
            this.iconBtn(
              t,
              "sp-pause",
              this.paused ? "play" : "pause",
              this.paused ? "Canlı izlemeyi sürdür" : "Canlı izlemeyi duraklat",
              (cx) => {
                this.paused = !this.paused;
                if (!this.paused) this.refresh(cx);
                else cx.notify();
              },
              this.paused
            )
          )
          .child(
            this.iconBtn(t, "sp-refresh", "refresh", "Şimdi yenile", (cx) => this.refresh(cx))
          )
          .when(this.overlayKind === "popup", (el) =>
            el.child(this.iconBtn(t, "sp-pin", "pin", "Sürüklenebilir canlı pencereye sabitle", () => this.pinAsWindow()))
          )
          .child(
            this.iconBtn(t, "sp-close", "close", "Kapat", () => {
              const id = props()?.overlay;
              if (id && shared("sero-pane.openOverlay") === id) setShared("sero-pane.openOverlay", null);
              closeOverlay(id);
            })
          )
      )
      // 2) Kapsam + Sekme Çubuğu
      .child(
        h_flex()
          .px(10)
          .py(6)
          .gap(6)
          .flex_none()
          .items_center()
          .justify_between()
          .border_b(1)
          .border_color(t.border)
          .child(
            this.scope === "pane"
              ? h_flex()
                  .gap(3)
                  .items_center()
                  .child(tabBtn("summary", "Özet", activeToolsCount + subsCount))
                  .child(tabBtn("timeline", "Akış", stepsCount))
                  .child(tabBtn("procs", "Süreçler", procsCount))
                  .child(tabBtn("output", "Çıktı"))
              : div().px(4).text_size(11.5).font_medium().text_color(t.muted).child("Herdr Genelinde Aktif Ajanlar")
          )
          .child(
            h_flex()
              .p(2)
              .gap(2)
              .rounded(6)
              .bg(t.background)
              .border(1)
              .border_color(t.border)
              .child(scopeBtn("pane", "Bu Panel"))
              .child(scopeBtn("all", allActiveCount > 0 ? `Tümü (${allActiveCount})` : "Tümü"))
          )
      )
      // 3) Kaydırılabilir İçerik Alanı
      .child(
        v_flex()
          .id("sp-body-scroll")
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .p(10)
          .child(
            this.scope === "all"
              ? this.renderAllActiveBody(t, cx)
              : this.tab === "timeline"
                ? this.renderTimelineBody(t)
                : this.tab === "procs"
                  ? this.renderProcsBody(t, cx)
                  : this.tab === "output"
                    ? this.renderOutputBody(t)
                    : this.renderSummaryBody(t, cx)
          )
      )
      // 4) Alt Bilgi & Hızlı Eylemler
      .child(
        h_flex()
          .px(10)
          .py(7)
          .gap(8)
          .flex_none()
          .items_center()
          .justify_between()
          .border_t(1)
          .border_color(t.border)
          .bg(t.chrome)
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .text_size(10.5)
              .text_color(t.dim)
              .when(this.loading, (el) =>
                el.child(svg(`${ICONS}/spinner.svg`).size(10.5).text_color(t.working).spin(900))
              )
              .child(
                this.paused
                  ? "Duraklatıldı"
                  : this.data?.updatedAt
                    ? `Canlı · ${formatClock(this.data.updatedAt)}`
                    : "Bağlanıyor..."
              )
          )
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .when(Boolean(this.targetPane || this.targetTerminal), (el) =>
                el.child(
                  h_flex()
                    .id("sp-focus-pane")
                    .h(24)
                    .px(8)
                    .gap(4)
                    .items_center()
                    .rounded(R)
                    .cursor_pointer()
                    .border(1)
                    .border_color(t.border)
                    .bg(t.background)
                    .text_size(11)
                    .text_color(t.foreground)
                    .hover((s) => s.bg(t.hover))
                    .on_mouse_down("left", stop)
                    .on_click((_e, cx) => {
                      cx.stop_propagation();
                      if (this.targetPane) run("pane.focus", { pane: this.targetPane });
                      else if (this.targetTerminal) run("agent.focus", { terminal: this.targetTerminal });
                      if (this.overlayKind === "popup") closeOverlay(props().overlay);
                    })
                    .child(svg(`${ICONS}/arrow-up-right.svg`).size(12).text_color(t.dim))
                    .child("Panele Git")
                )
              )
              .when(Boolean(this.targetTerminal), (el) =>
                el.child(
                  h_flex()
                    .id("sp-interrupt")
                    .h(24)
                    .px(8)
                    .gap(4)
                    .items_center()
                    .rounded(R)
                    .cursor_pointer()
                    .border(1)
                    .border_color(confirmingOwn ? (t.ansi1 ?? t.blocked) : t.border)
                    .bg(confirmingOwn ? tintBg(t.ansi1 ?? t.blocked, "24") : t.background)
                    .text_size(11)
                    .font_medium()
                    .text_color(confirmingOwn ? (t.ansi1 ?? t.blocked) : t.muted)
                    .hover((s) => s.bg(tintBg(t.ansi1 ?? t.blocked, "22")).text_color(t.ansi1 ?? t.blocked))
                    .tooltip(confirmingOwn ? "Onaylamak için tekrar tıkla" : "Çalışan işlemi durdur (Ctrl+C)")
                    .on_mouse_down("left", stop)
                    .on_click((_e, cx) => {
                      cx.stop_propagation();
                      this.requestInterrupt(this.targetTerminal, name, cx);
                    })
                    .child(svg(`${ICONS}/stop.svg`).size(11.5))
                    .child(confirmingOwn ? "Emin misin? Kes" : "Kes")
                )
              )
          )
      );
  }

  render(cx) {
    if (this.mode === "inspector") return this.renderInspector(cx);
    return this.renderHeader(cx);
  }
}
