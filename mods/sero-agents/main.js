// Sero Agents: Orijinal Herdr ajan listesinin Türkçe sürümü (öncelikli veya alana göre gruplu görünüm).
import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, terminals, panes, focused, spaces, run, hc, notify, theme, shared, setShared, setAgentOrder, openOverlay, closeOverlay, props, window, layout } from "herdr";

import { MONO as LMONO, fill as lisaFill, onFill as lisaOnFill, statusFill as lisaStatusFill, lift as lisaLift, chip as lisaChip, label as lisaLabel } from "./lisa.js";

// Lisa look when the theme carries Lisa fills (lisa-day / lisa-dusk).
const isLisa = (t) => Boolean(t?.fill_1);
// The theme as seen on a fill: every text colour becomes the fill's ink.
const onPill = (t, n) => {
  const ink = lisaOnFill(t, n);
  return { ...t, foreground: ink, muted: ink, dim: ink, done: ink, blocked: ink, working: ink, idle: ink,
    input: "#00000022", hover: "#00000014", selected: "#00000000", raised: "#00000022" };
};

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  if (!narrow()) setShared("sidebar.width", width);
  setShared("sidebar.collapsed", !narrow());
  run("layout.resize", { id: "sidebar", px: narrow() ? (shared("sidebar.width") ?? 268) : window()?.platform === "macos" ? 76 : 44 });
}

const clean = (s) => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

function leadPanes(all) {
  const leads = new Map();
  for (const p of all) {
    if (!p.terminal) continue;
    const current = leads.get(p.tab);
    if (!current || (!current.program?.agent && (p.program?.agent || (!current.focused && p.focused)))) leads.set(p.tab, p);
  }
  return leads;
}

function title(tab, l) {
  const prog = l?.program?.name;
  const live = clean(l?.title);
  const path = /^[~/]|^[A-Za-z]:\\/.test((l?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== (l?.terminal ?? l?.address) && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== l?.program?.key;
  return (tab.name === prog || !tab.named) && telling ? live : tab.name;
}

const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
const kidStatus = (k, listed) => {
  if (listed.has(k.address)) return listed.get(k.address);
  const s = k.status;
  return s === "error" ? "blocked" : s === "done" ? "idle" : s;
};
const SORTS = [
  { id: "priority", label: "Öncelik", icon: "clock" },
  { id: "grouped", label: "Alana göre grupla", icon: "layers" },
];
const sortOf = () => SORTS.find((s) => s.id === shared("agents.sort")) ?? SORTS[0];
const SECTION = { 4: "Onay bekliyor", 3: "Bitti", 2: "Çalışıyor", 1: "Boşta" };
const SECTION_STATUS = { 4: "blocked", 3: "done", 2: "working" };

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1dk";
  if (m < 60) return `${m}dk`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}sa` : `${Math.floor(h / 24)}g`;
}

function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

const DEFAULT_QUICK_COMMANDS = [
  { cmd: "/compact", desc: "Bağlamı sıkıştır, yer aç" },
  { cmd: "/plan", desc: "Adım adım plan oluştur" },
  { cmd: "/goal", desc: "Hedef odaklı derin çalışma" },
  { cmd: "/grill-me", desc: "Tasarım için soru-cevap yap" },
  { cmd: "/teamwork", desc: "Çoklu ajan takımı kur" },
  { cmd: "/btw", desc: "Bağlamı bozmadan hızlı yan soru sor" },
];

function agentMenuItems(agent) {
  return {
    label: agent?.program?.name || "Ajan",
    items: [
      ...DEFAULT_QUICK_COMMANDS,
      { cmd: "Tüm komutlar →", desc: "Sağdaki Komutlar panelini aç", action: "open_panel", sep: true },
      { cmd: "Ctrl+C", desc: "Ajanı durdur (kesinti gönder)", action: "interrupt" },
      {
        cmd: agent?.pinned ? "Sabitlemeyi kaldır" : "Üste sabitle",
        desc: agent?.pinned ? "Sabitlenenlerden çıkar" : "Ajan listesinin üstüne tuttur",
        action: "pin",
      },
    ],
  };
}

export default class SeroAgents extends View {
  init(_props, cx) {
    if (props()?.sortMenu) return;
    if (props()?.cmdMenu) {
      this.cmdIndex = 0;
      this.handle = cx.focus_handle();
      this.handle.focus();
      return;
    }
    this.folded = new Set();
    try { this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}"); } catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    try { this.pendingPins = JSON.parse(localStorage.getItem("pins") ?? "[]"); } catch { this.pendingPins = []; }
    if (!Array.isArray(this.pendingPins)) this.pendingPins = [];
    if (!this.pendingPins.length) localStorage.removeItem("pins");
    this.migratingPins = new Set();
    cx.timer.every(30000, (cx) => cx.notify());
  }

  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const s = a.status === "done" ? "idle" : a.status;
      if (this.changed[a.address]?.s === s) continue;
      this.changed[a.address] = { s, at: now };
      dirty = true;
    }
    if (!dirty) return;
    const listed = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed)) if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem("changed", JSON.stringify(this.changed));
  }

  migratePins(all) {
    const listed = new Map(all.filter((t) => t.state === "live").map((t) => [t.address, t]));
    const pending = this.pendingPins.filter((address) => {
      const terminal = listed.get(address);
      if (!terminal) return true;
      if (terminal.labels?.["herdr.pinned"]) return false;
      if (!this.migratingPins.has(address)) {
        this.migratingPins.add(address);
        run("terminal.pin", { terminal: address, pinned: true });
      }
      return true;
    });
    if (pending.length === this.pendingPins.length) return;
    this.pendingPins = pending;
    if (pending.length) localStorage.setItem("pins", JSON.stringify(pending));
    else localStorage.removeItem("pins");
  }

  since(a) {
    return this.changed[a.address]?.at ?? 0;
  }

  rank(a) {
    return RANK[a.status] ?? 0;
  }

  sortMenu(t) {
    const on = sortOf().id;
    return v_flex()
      .w_full()
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .child(div().px(8).pt(4).pb(6).text_size(11).text_color(t.dim).child("Ajanları sırala"))
      .children(SORTS.map((s) => h_flex()
        .id(`sort-${s.id}`)
        .h(31)
        .px(8)
        .gap(9)
        .rounded(7)
        .items_center()
        .text_color(t.foreground)
        .hover((el) => el.bg(t.hover))
        .on_click(() => {
          setShared("agents.sort", s.id);
          closeOverlay(props().overlay);
        })
        .child(svg(`mods/workspace-chrome/${s.icon}.svg`).size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().child(s.label))
        .when(s.id === on, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(14).flex_none().text_color(t.foreground)))));
  }

  openCmdMenu(a, all) {
    const term = all.find((x) => x.address === a.address);
    const agent = {
      address: a.address,
      pane: a.pane ?? null,
      app: a.app ?? null,
      program: a.program ?? term?.program ?? null,
      pinned: Boolean(a.pinned),
      argv: term?.argv ?? null,
    };
    const { items } = agentMenuItems(agent);
    const height = Math.min(440, 40 + items.length * 31 + 20);
    openOverlay({
      mod: "sero-agents",
      kind: "popup",
      width: 370,
      height,
      props: { cmdMenu: true, agent },
    });
  }

  chooseCmd(item, agent) {
    if (!item || !agent?.address) return;
    if (agent.pane) run("pane.focus", { pane: agent.pane });
    else run("pane.focus", { terminal: agent.address });

    if (item.action === "open_panel") {
      run("layout.select", { stack: "panel-body", child: "slashcommands" });
      run("layout.show", { id: "panel" });
    } else if (item.action === "pin") {
      run("terminal.pin", { terminal: agent.address, pinned: !agent.pinned });
    } else if (item.action === "interrupt") {
      hc(["interrupt", agent.address]).catch((err) => {
        notify({ title: "Durdurulamadı", body: String(err?.message ?? err), level: "error" });
      });
    } else if (item.cmd) {
      hc(["send", agent.address, item.cmd]).then((res) => {
        if (res && res.code !== 0) {
          notify({ title: "Komut gönderilemedi", body: (res.stderr || res.stdout || "").trim() || `Hata kodu: ${res.code}`, level: "error" });
        }
      }).catch((err) => {
        notify({ title: "Komut gönderilemedi", body: String(err?.message ?? err), level: "error" });
      });
    }
    closeOverlay(props().overlay);
  }

  cmdMenu(t) {
    const agent = props()?.agent;
    const { label, items } = agentMenuItems(agent);
    const addr = agent?.address ?? "";
    const listHeight = Math.min(380, items.length * 30 + 16);
    return v_flex()
      .id("sero-agent-cmd-menu")
      .track_focus(this.handle)
      .w_full()
      .p(6)
      .bg(t.popover)
      .text_size(12.5)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.cmdIndex = (this.cmdIndex + 1) % items.length;
        else if (e.key === "up") this.cmdIndex = (this.cmdIndex + items.length - 1) % items.length;
        else if (e.key === "enter") { this.chooseCmd(items[this.cmdIndex], agent); return; }
        else if (e.key === "escape") { closeOverlay(props().overlay); return; }
        else return;
        cx.notify();
      })
      .child(
        h_flex()
          .px(8)
          .pt(4)
          .pb(7)
          .gap(6)
          .flex_none()
          .items_center()
          .justify_between()
          .border_b(1)
          .border_color(t.border)
          .child(div().text_size(11.5).font_semibold().text_color(t.foreground).truncate().child(`${label} Komutları`))
          .when(Boolean(addr), (el) => el.child(div().text_size(10.5).text_color(t.dim).child(addr))),
      )
      .child(
        v_flex()
          .id("sero-agent-cmd-list")
          .w_full()
          .h(listHeight)
          .pt(4)
          .overflow_y_scrollbar()
          .children(
            items.map((it, i) =>
              v_flex()
                .flex_none()
                .when(Boolean(it.sep), (el) => el.child(div().mx(6).my(4).h(1).bg(t.border)))
                .child(
                  h_flex()
                    .id(`acmd-${i}`)
                    .h(30)
                    .px(8)
                    .gap(10)
                    .rounded(6)
                    .flex_none()
                    .items_center()
                    .cursor_pointer()
                    .when(i === this.cmdIndex, (el) => el.bg(t.selected))
                    .hover((s) => s.bg(t.hover))
                    .on_click(() => this.chooseCmd(it, agent))
                    .child(
                      div()
                        .w(122)
                        .flex_none()
                        .truncate()
                        .font_semibold()
                        .text_size(12)
                        .text_color(it.action === "interrupt" ? t.blocked : (it.action ? t.muted : t.accent))
                        .child(it.cmd),
                    )
                    .child(
                      div()
                        .flex_1()
                        .min_w(0)
                        .truncate()
                        .text_size(11.8)
                        .text_color(t.muted)
                        .child(it.desc),
                    ),
                ),
            ),
          ),
      );
  }

  peek(addr) {
    run("terminal.peek", { terminal: addr });
  }

  tree(all, addr, lead = []) {
    const kids = all.filter((k) => k.parent === addr && k.state === "live");
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1;
      return [
        { t: k, lines: [...lead, last ? "└" : "├"] },
        ...this.tree(all, k.address, [...lead, last ? "" : "│"]),
      ];
    });
  }

  subRow(t, s, shown, compact, all) {
    const k = s.t;
    const st = kidStatus(k, this.listed);
    const pic = icon(k.program, 14, t.foreground);
    const on = k.address === shown;
    return h_flex()
      .id(`sub-${k.address}`)
      .pl(39)
      .pr(8)
      .rounded(8)
      .h(26)
      .flex_none()
      .gap(0)
      .items_center()
      .text_size(12.5)
      .when(on, (el) => el.bg(t.raised))
      .hover((s) => s.bg(t.hover))
      .on_click(() => (this.listed.has(k.address) ? run("pane.focus", { terminal: k.address }) : this.peek(k.address)))
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        this.openCmdMenu(k, all);
      })
      .children(s.lines.map((l) => div().self_start().mt(-4).w(9).h(17).mr(4).flex_none()
        .when(Boolean(l), (el) => el.border_l(1.5).border_color(t.input))
        .when(l === "└" || l === "├", (el) => el.border_b(1.5).rounded_bl(6))))
      .when(Boolean(pic), (el) => el.child(div().mr(8).child(pic)))
      .child(div().flex_1().truncate().text_color(on ? t.foreground : t.muted).child(k.name || k.template || k.program?.name || k.address))
      .child(this.status(t, { status: st }, compact));
  }

  status(t, a, compact = false) {
    const page = this.page;
    if (isLisa(page)) {
      if (a.status === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).mx(1).flex_none().text_color(t.foreground).spin(900);
      if (a.status === "blocked") return lisaChip(page, compact ? "!" : "Onay bekliyor", 3).h(20).px(compact ? 6 : 8).text_size(compact ? 10.5 : 9.5);
      return div();
    }
    const color = t[a.status] ?? t.dim;
    if (a.status === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).mx(1).flex_none().text_color(t.working).spin(900);
    if (a.status === "blocked" && compact) return div().size(14).flex_none().rounded(4).bg(t.blocked + "26").text_size(10.5).font_bold().text_color(t.blocked).flex().items_center().justify_center().child("!");
    if (a.status === "blocked") return div().flex_none().px(6).h(18).rounded(5).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).flex().items_center().child("Onay bekliyor");
    if (a.status === "idle") return div().size(7).mx(3).flex_none().rounded(4).border(1.5).border_color(t.idle ?? t.dim);
    return div().size(7).mx(3).flex_none().rounded(4).bg(a.status === "done" ? color : t.dim + "00");
  }

  render() {
    const t = theme();
    if (props()?.sortMenu) return this.sortMenu(t);
    if (props()?.cmdMenu) return this.cmdMenu(t);
    const lisa = isLisa(t);
    this.page = t;
    const collapsed = narrow();
    const sort = sortOf();
    let list = agents();
    this.listed = new Map(list.map((a) => [a.address, a.status]));
    const all = terminals();
    this.migratePins(all);
    const shown = focused()?.agent;
    const now = Date.now();
    this.track(list, now);
    const nested = new Set(collapsed ? [] : list.flatMap((a) => this.tree(all, a.address).map((s) => s.t.address)));
    list = list.filter((a) => a.pinned || !nested.has(a.address));
    const tabCounts = new Map();
    for (const a of list) tabCounts.set(a.tab, (tabCounts.get(a.tab) ?? 0) + 1);
    const byPriority = sort.id === "priority";
    const kidRank = (k) => { const s = kidStatus(k, this.listed); return RANK[s === "done" ? "idle" : s] ?? 0; };
    const urgency = new Map(list.map((a) => [a.address, Math.max(this.rank(a), ...this.tree(all, a.address).map((s) => kidRank(s.t)))]));
    const rankOf = (a) => urgency.get(a.address);
    if (byPriority) list = [...list].sort((x, y) => rankOf(y) - rankOf(x) || this.since(y) - this.since(x) || y.seq - x.seq);
    const pinned = list.filter((a) => a.pinned);
    const rest = list.filter((a) => !a.pinned);
    list = [...pinned, ...rest];
    setAgentOrder(list.map((a) => a.address));

    const withKids = (a, i) => {
      const subs = collapsed ? [] : this.tree(all, a.address);
      const r = row(a, i, subs);
      if (this.folded.has(a.address)) return [r];
      return [r, ...subs.map((s) => this.subRow(t, s, shown, byPriority, all))];
    };

    const fold = (a, subs) => {
      const sts = subs.map((s) => kidStatus(s.t, this.listed));
      const top = sts.reduce((m, s) => ((RANK[s] ?? 0) > (RANK[m] ?? 0) ? s : m), null);
      const open = !this.folded.has(a.address);
      return div()
        .id(`fold-${a.address}`)
        .h(18)
        .px(3)
        .gap(3)
        .flex()
        .items_center()
        .rounded(4)
        .text_size(11)
        .text_color(open ? t.dim : (t[top] ?? t.dim))
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          open ? this.folded.add(a.address) : this.folded.delete(a.address);
          cx.notify();
        })
        .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).flex_none())
        .when(!open, (el) => el.child(String(subs.length)));
    };

    const leads = leadPanes(panes());
    const tabs = new Map(spaces().flatMap((s) => s.tabs).map((tab) => [tab.id, tab]));
    const labels = new Map(list.map((a) => {
      const tab = tabs.get(a.tab);
      const many = tabCounts.get(a.tab) > 1;
      return [a.address, tab ? title(many ? { ...tab, named: false } : tab, many ? a : leads.get(a.tab)) : (a.title || a.program?.name || "")];
    }));
    const label = (a) => labels.get(a.address);
    const detail = new Map(list.map((a) => [a.address, /^\d+$/.test(label(a)) ? null : label(a)]));
    const seen = {};
    for (const a of list) { const k = `${a.space_name}\u0000${detail.get(a.address) ?? ""}`; seen[k] = (seen[k] ?? 0) + 1; }
    for (const a of list) {
      if (detail.get(a.address) == null && seen[`${a.space_name}\u0000`] > 1) detail.set(a.address, label(a));
    }

    // Lisa: the row is a 36px pill of its status fill; the focused one lifts.
    const row = (a, i, subs = []) => {
      if (!lisa) return rowWith(t, a, i, subs);
      const n = lisaStatusFill(a.status);
      // No shadow; the focused agent carries a thicker black edge.
      const el = rowWith(onPill(t, n), a, i, subs).bg(lisaFill(t, n)).border_color(t.border).rounded_full()
        .when(a.focused, (el) => el.border(4)).when(!a.focused, (el) => el.border_3());
      return collapsed ? el.h(28).mb(4) : lisaLift(t, el.h(36).px(10), false);
    };
    const rowWith = (t, a, i, subs = []) => {
      const pic = icon(a.program, 16, t.foreground);
      const more = detail.get(a.address);
      const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
      if (collapsed) {
        return h_flex()
          .id(`ag-${a.address}`)
          .h(26)
          .mx(6)
          .px(2)
          .rounded(6)
          .flex_none()
          .items_center()
          .gap(4)
          .when(a.focused, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .on_click(() => run("pane.focus", { pane: a.pane }))
          .on_mouse_down("right", (_e, cx) => {
            cx.stop_propagation();
            this.openCmdMenu(a, all);
          })
          .child(div().flex_1().min_w(0).whitespace_nowrap().text_right().text_color(a.focused ? t.foreground : t.muted).child(String(i + 1)))
          .child(h_flex().w(14).flex_none().items_center().justify_center().child(this.status(t, a, true)));
      }
      const when = this.since(a);
      const idle = a.status === "idle" && !a.focused;
      const isPinned = a.pinned;
      const pin = div()
        .id(`pin-${a.address}`)
        .flex_none()
        .p(2)
        .rounded(4)
        .text_color(t.dim)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(isPinned ? "Sabitlemeyi kaldır" : "Üste sabitle")
        .on_click((_e, cx) => {
          cx.stop_propagation();
          run("terminal.pin", { terminal: a.address, pinned: !isPinned });
          this.hovered = null;
          cx.notify();
        })
        .child(svg(`mods/workspace-chrome/${isPinned ? "pin-off" : "pin"}.svg`).size(13));
      const full = byPriority || isPinned;
      const name = full ? a.space_name || label(a) : more ?? (/^\d+$/.test(label(a)) ? a.program?.name || label(a) : label(a));
      return h_flex()
        .id(`ag-${a.address}`)
        .px(8)
        .h(30)
        .flex_none()
        .rounded(8)
        .items_center()
        .gap(9)
        .when(a.focused, (el) => el.bg(t.selected))
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_hover((on, cx) => {
          if (on) this.hovered = a.address;
          else if (this.hovered === a.address) this.hovered = null;
          cx.notify();
        })
        .on_click(() => run("pane.focus", { pane: a.pane }))
        .on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation();
          this.openCmdMenu(a, all);
        })
        .when(Boolean(pic), (el) => el.child(div().id(`agent-fold-${a.address}`)
          .when(subs.length > 0, (el) => el.on_click((_e, cx) => {
            cx.stop_propagation();
            this.folded.has(a.address) ? this.folded.delete(a.address) : this.folded.add(a.address);
            cx.notify();
          })).child(pic)))
        .child(h_flex().flex_1().min_w(0).gap(5).items_center()
          .child(div().min_w(0).max_w(full && more ? 120 : 200).truncate().text_color(idle ? t.muted : t.foreground).child(name))
          .when(full && Boolean(more), (el) => el.child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(`\u00b7 ${more}`))))
        .when(Boolean(machine), (el) => el.child(div().text_size(10).text_color(t.dim).child(machine)))
        .when(subs.length > 0, (el) => el.child(fold(a, subs)))
        .when(this.hovered === a.address, (el) => el.child(pin))
        .when(this.hovered !== a.address && Boolean(when), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(duration(now - when))))
        .child(this.status(t, a, byPriority && !isPinned));
    };

    const groups = pinned.length ? [{ id: "pinned", label: "Sabitlenenler", status: null, members: pinned }] : [];
    for (const a of rest) {
      const r = rankOf(a) || RANK.idle;
      const id = byPriority ? `sec-${r}` : `sp-${a.space}`;
      if (groups.at(-1)?.id === id) groups.at(-1).members.push(a);
      else groups.push({ id, label: byPriority ? SECTION[r] : a.space_name || "", status: byPriority ? SECTION_STATUS[r] : null, members: [a] });
    }

    const header = (g) => {
      const open = !this.folded.has(g.id);
      const top = g.members.reduce((m, a) => ((RANK[a.status] ?? 0) > (RANK[m] ?? 0) ? a.status : m), null);
      return h_flex()
        .id(g.id)
        .px(8)
        .pt(8)
        .h(30)
        .flex_none()
        .gap(6)
        .items_center()
        .text_size(11)
        .font_medium()
        .cursor_pointer()
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => {
          open ? this.folded.add(g.id) : this.folded.delete(g.id);
          cx.notify();
        })
        .when(lisa, (el) => el.child(lisaLabel(t, g.label).truncate())
          .child(lisaChip(t, String(g.members.length), lisaStatusFill(g.status ?? top)).h(18).px(7).text_size(10)))
        .when(!lisa, (el) => el.child(div().truncate().text_color(t[g.status] ?? t.dim).child(g.label))
          .when(byPriority || !open, (el) => el.child(div().text_color(t.dim).child(String(g.members.length)))))
        .child(div().flex_1())
        .when(!open, (el) => el
          .when(!byPriority && top && top !== "idle", (el) => el.child(this.status(t, { status: top }, true)))
          .child(svg("mods/workspace-chrome/chevron-right.svg").size(11).flex_none().text_color(t.dim)));
    };
    const rows = collapsed
      ? list.flatMap(withKids)
      : groups.flatMap((g) => [header(g), ...(this.folded.has(g.id) ? [] : g.members.flatMap(withKids))]);

    return v_flex()
      .size_full()
      .min_h(0)
      .bg(t.chrome)
      .when(lisa, (el) => el.border_t_3())
      .when(!lisa, (el) => el.border_t(1))
      .border_color(t.border)
      .text_size(13)
      .when(!collapsed, (el) =>
        el.child(
          h_flex()
            .px(16)
            .h(41)
            .pt(14)
            .pb(5)
            .flex_none()
            .items_center()
            .justify_between()
            .child(lisa ? lisaLabel(t, "Ajanlar") : div().text_size(11.5).font_medium().text_color(t.dim).child("Ajanlar"))
            .child(
              div()
                .id("ag-sort")
                .text_size(11)
                .text_color(t.dim)
                .hover((s) => s.text_color(t.foreground))
                .on_click(() => openOverlay({ mod: "sero-agents", kind: "popup", width: 200, height: 140, props: { sortMenu: true } }))
                .tooltip(`Ajanları sırala: ${sort.label}`)
                .child(svg(`mods/workspace-chrome/${sort.icon}.svg`).size(14)),
            ),
        ),
      )
      .when(list.length === 0 && !collapsed, (el) =>
        el.child(div().px(12).text_size(12).text_color(t.dim).child("Henüz ajan durumu yok. Ajanlar durum bildirdiğinde burada görünür.")),
      )
      .child(v_flex().id("ag-list").flex_1().min_h(0).px(collapsed ? 0 : 8).overflow_y_scrollbar().mode("always").children(rows))
      .when(collapsed, (el) =>
        el.child(
          h_flex()
            .h(28)
            .items_center()
            .justify_center()
            .child(
              div()
                .id("collapse")
                .text_size(13)
                .text_color(t.dim)
                .hover((s) => s.text_color(t.foreground))
                .on_click(toggleSidebar)
                .child("»"),
            ),
        ),
      );
  }
}
