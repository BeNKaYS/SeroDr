import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { spaces, panes, focused, run, openOverlay, closeOverlay, theme, window, shared, setShared, layout, settings, props } from "herdr";
// A copy of mods/run-scripts/scripts.js: a mod can only import from its own folder.
import { findProject, control as runControl } from "./run-scripts.js";
import { MONO, fill, onFill, statusFill, upper } from "./lisa.js";

// Lisa look when the theme carries Lisa fills (lisa-day / lisa-dusk).
const isLisa = (t) => Boolean(t.fill_1);

// SeroDr sekme çubuğu: klasör_adres adlandırma, görsel çizgili sürükle-bırak,
// son sekmenin yanında +, sekme sınırı + taşan sekmeler ⋮ menüsü,
// sağdaki panel butonlarını sıralama ve ⋮ içine atıp gizleme.
const ICONS = "mods/sero-tabs/icons";
const R = 4;
const OPEN_PANEL = "nightfall.panel.open";
const DEFAULT_PANEL = "files";
const TOOLBAR_PREFS_KEY = "sero-tabs.toolbar.prefs";
const TAB_OVERFLOW_KEY = "sero-tabs.overflow.ids";
const DRAG_DISTANCE = 8;
const TAB_MIN_W = 140;
const TAB_MAX_W = 220;
const TAB_RESERVED_W = 84; // + butonu ve sekme ⋮ butonu için ayrılan alan
const bright = (t) => (settings()?.dark === false ? t.foreground : t.ansi15);

const PANEL_DEFS = [
  { id: "files", label: "Dosyalar", icon: "mods/workspace-chrome/files.svg" },
  { id: "changes", label: "Değişiklikler", icon: "mods/workspace-chrome/git-compare.svg" },
  { id: "editor", label: "Düzenleyici", icon: "mods/file-editor/file.svg" },
  { id: "git", label: "Git", icon: "mods/git-graph/icons/graph.svg" },
  { id: "quotas", label: "Kotalar", icon: "mods/ai-quotas/gauge.svg" },
  { id: "skills", label: "Beceriler", icon: "mods/sero-mcpskill/mcp.svg" },
  { id: "slashcommands", label: "Komutlar", icon: "terminal" },
];

const STATES = {
  blocked: { color: "blocked", tone: "blocked", since: (m) => `bekliyor ${m}` },
  working: { color: "working", tone: "dim", since: (m) => `çalışıyor ${m}` },
  done: { color: "done", tone: "done", since: (m) => `${m} önce bitti` },
  idle: { color: "idle", tone: "dim", since: null },
};

function dot(t, st, size = 9, spin = size + 2) {
  const color = t[STATES[st]?.color] ?? t.dim;
  if (st === "working") return svg(`${ICONS}/dot-spin.svg`).size(spin).flex_none().text_color(color).spin(900);
  if (st === "idle") return div().size(size).flex_none().rounded_full().border(1.5).border_color(color);
  return st ? div().size(size).flex_none().rounded_full().bg(color) : null;
}

function dropLine(t, after) {
  return div()
    .id("drop-indicator")
    .absolute()
    .top(3)
    .bottom(3)
    .w(2)
    .rounded(1)
    .bg(t.accent)
    .when(after, (el) => el.right(-1))
    .when(!after, (el) => el.left(-1));
}

function afterMiddle(event) {
  return (event?.local_position?.x ?? 0) > (event?.bounds?.width ?? Infinity) / 2;
}

function folderBase(path) {
  if (!path) return "";
  const trimmed = String(path).replace(/[\\/]+$/, "");
  if (!trimmed) return path.startsWith("/") ? "/" : "";
  const parts = trimmed.split(/[\\/]/);
  return parts[parts.length - 1] || trimmed;
}

// Sekme adı: kullanıcı adlandırdıysa kendi adı; aksi halde klasör_adres (örn. Herdr_t3).
function heading(tab, ps, space) {
  if (tab.named) return tab.name;
  const mine = ps.filter((p) => p.tab === tab.id && p.terminal);
  const lead = mine.find((p) => p.program?.agent) ?? mine.find((p) => p.focused) ?? mine[0];
  const folder = folderBase(lead?.cwd || space?.folder) || space?.name || "";
  const rawAddr = lead?.terminal || "";
  const addr = rawAddr.includes("/") ? rawAddr.split("/").pop() : rawAddr;
  if (folder && addr) return `${folder}_${addr}`;
  if (addr) return addr;
  if (folder) return folder;
  return lead?.program?.name || "";
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

function tabMoveIndex(tabs, dragId, targetId, after) {
  const from = tabs.findIndex((t) => t.id === dragId);
  if (from < 0) return null;
  if (targetId === "__end__") return tabs.length;
  const to = tabs.findIndex((t) => t.id === targetId);
  if (to < 0) return null;
  let pos = to + (after ? 1 : 0);
  if (from < pos) pos -= 1;
  if (pos === from) return null;
  return Math.max(1, Math.min(tabs.length, pos + 1));
}

// Sekmeleri ölçülü genişliğe göre görünür ve taşan (⋮ menüsü) olarak böler; aktif sekme hep görünür kalır.
function partitionTabs(tabs, areaWidth) {
  if (!tabs.length) return { visible: [], overflow: [] };
  const usable = Math.max(TAB_MIN_W, (areaWidth || 640) - TAB_RESERVED_W);
  const maxVisible = Math.max(1, Math.floor(usable / TAB_MIN_W));
  if (tabs.length <= maxVisible) return { visible: tabs, overflow: [] };
  const visible = tabs.slice(0, maxVisible);
  const overflow = tabs.slice(maxVisible);
  const activeIdx = overflow.findIndex((t) => t.active);
  if (activeIdx >= 0) {
    const activeTab = overflow.splice(activeIdx, 1)[0];
    const displaced = visible.pop();
    visible.push(activeTab);
    if (displaced) overflow.unshift(displaced);
  }
  return { visible, overflow };
}

function loadToolbarPrefs() {
  const mem = shared(TOOLBAR_PREFS_KEY);
  if (mem && typeof mem === "object") return mem;
  try {
    const raw = JSON.parse(localStorage.getItem(TOOLBAR_PREFS_KEY) ?? "null");
    if (raw && typeof raw === "object") {
      const prefs = {
        order: Array.isArray(raw.order) ? raw.order : [],
        hidden: Array.isArray(raw.hidden) ? raw.hidden : [],
      };
      setShared(TOOLBAR_PREFS_KEY, prefs);
      return prefs;
    }
  } catch { /* yoksay */ }
  return { order: [], hidden: [] };
}

function saveToolbarPrefs(prefs) {
  const clean = {
    order: Array.isArray(prefs.order) ? [...new Set(prefs.order)] : [],
    hidden: Array.isArray(prefs.hidden) ? [...new Set(prefs.hidden)] : [],
  };
  setShared(TOOLBAR_PREFS_KEY, clean);
  try { localStorage.setItem(TOOLBAR_PREFS_KEY, JSON.stringify(clean)); } catch { /* yoksay */ }
  return clean;
}

function orderedPanels(panelIds, prefs) {
  const avail = PANEL_DEFS.filter((d) => panelIds.has(d.id));
  const hiddenSet = new Set(prefs.hidden ?? []);
  const rank = new Map((prefs.order ?? []).map((id, i) => [id, i]));
  const sorted = avail.slice().sort((a, b) => {
    const ra = rank.has(a.id) ? rank.get(a.id) : 1000 + PANEL_DEFS.findIndex((x) => x.id === a.id);
    const rb = rank.has(b.id) ? rank.get(b.id) : 1000 + PANEL_DEFS.findIndex((x) => x.id === b.id);
    return ra - rb;
  });
  return {
    visible: sorted.filter((d) => !hiddenSet.has(d.id)),
    hidden: sorted.filter((d) => hiddenSet.has(d.id)),
  };
}

export default class Tabs extends View {
  init(_props, cx) {
    this.project = null;
    this.hovered = null;
    this.tabDrag = null;
    this.btnDrag = null;
    this.tabAreaWidth = 640;
    this.ignoreClickUntil = 0;
    this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}");
    const mode = props()?.mode;
    if (mode !== "overflow" && mode !== "tab-overflow") {
      cx.timer.every(15000, (cx) => this.detectProject(cx, true));
    }
  }

  detectProject(cx, force = false) {
    const f = focused(), space = spaces().find((s) => s.active);
    let pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
    if (pane && !pane.terminal) pane = panes().find((p) => p.tab === pane.tab && p.terminal && p.cwd) ?? null;
    const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
    const cwd = pane?.cwd ?? f?.cwd ?? space?.folder ?? null, key = JSON.stringify([cwd, on]);
    if ((key === this.projectKey && !force) || this.detecting) return;
    this.projectKey = key; this.detecting = true;
    cx.spawn(async (cx) => {
      try { const p = await findProject(cwd, on); if (this.projectKey === key) this.project = p; }
      catch { if (this.projectKey === key) this.project = null; }
      finally { this.detecting = false; cx.notify(); }
    });
  }

  syncPanel(space, panel, body, enabled) {
    if (!space || !panel) return;
    const tab = space.tabs?.find((t) => t.active)?.id;
    const key = tab ? `${space.id}/${tab}` : space.id;
    const now = panel.hidden ? null : body?.active ?? null;
    const asked = shared(OPEN_PANEL);
    if (asked?.space === space.id && asked.at !== this.asked && Date.now() - asked.at < 2000 && enabled.includes(asked.panel)) {
      this.asked = asked.at;
      this.key = key;
      this.pending = { want: asked.panel, until: Date.now() + 1000 };
      run("layout.select", { stack: "panel-body", child: asked.panel });
      run("layout.show", { id: "panel" });
      return;
    }
    if (key !== this.key) {
      this.key = key; this.pending = null;
      const stored = key in this.panels ? this.panels[key] : DEFAULT_PANEL;
      const want = stored === null ? null : enabled.includes(stored) ? stored : DEFAULT_PANEL;
      if (want !== now) {
        this.pending = { want, until: Date.now() + 1000 };
        if (want) { run("layout.select", { stack: "panel-body", child: want }); run("layout.show", { id: "panel" }); }
        else run("layout.hide", { id: "panel" });
        return;
      }
    }
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[key] === now) return;
    this.panels[key] = now;
    const live = new Set(spaces().flatMap((sp) => (sp.tabs ?? []).map((t) => `${sp.id}/${t.id}`)));
    for (const k of Object.keys(this.panels)) if (!live.has(k)) delete this.panels[k];
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }

  togglePanel(id, panel, body) {
    const on = panel && !panel.hidden && body?.active === id;
    if (on) run("layout.hide", { id: "panel" });
    else { run("layout.select", { stack: "panel-body", child: id }); run("layout.show", { id: "panel" }); }
  }

  // ---- Sekme sürükle-bırak ----
  beginTabDrag(c, e, cx) {
    cx.stop_propagation();
    this.btnDrag = null;
    if (e.click_count === 2) {
      this.tabDrag = null;
      run("tab.rename", { id: c.id });
      return;
    }
    const point = e.position ?? { x: 0, y: 0 };
    this.tabDrag = { id: c.id, start: point, active: false, target: null };
  }

  hoverTabDrag(targetId, e, cx, forceAfter = null) {
    const drag = this.tabDrag;
    if (!drag) return;
    const point = e.position ?? drag.start;
    if (!drag.active) {
      const dist = Math.hypot(point.x - drag.start.x, point.y - drag.start.y);
      if (dist >= DRAG_DISTANCE) drag.active = true;
    }
    if (drag.active) {
      const after = forceAfter !== null ? forceAfter : afterMiddle(e);
      if (drag.target?.id !== targetId || drag.target?.after !== after) {
        drag.target = { id: targetId, after };
        cx.notify();
      }
    }
  }

  finishTabDrag(space, fallbackTabId, cx) {
    const drag = this.tabDrag;
    this.tabDrag = null;
    if (!drag) return;
    if (drag.active && drag.target && space) {
      const idx = tabMoveIndex(space.tabs ?? [], drag.id, drag.target.id, drag.target.after);
      if (idx !== null) run("tab.move", { id: drag.id, index: idx });
      this.ignoreClickUntil = Date.now() + 250;
    } else if (!drag.active && fallbackTabId) {
      run("tab.select", { id: fallbackTabId });
    }
    cx.notify();
  }

  // ---- Panel butonu sürükle-bırak (sırala veya ⋮ içine gizle) ----
  beginBtnDrag(id, e, cx) {
    cx.stop_propagation();
    this.tabDrag = null;
    const point = e.position ?? { x: 0, y: 0 };
    this.btnDrag = { id, start: point, active: false, target: null };
  }

  hoverBtnDrag(target, e, cx) {
    const drag = this.btnDrag;
    if (!drag) return;
    const point = e.position ?? drag.start;
    if (!drag.active) {
      const dist = Math.hypot(point.x - drag.start.x, point.y - drag.start.y);
      if (dist >= DRAG_DISTANCE) drag.active = true;
    }
    if (drag.active) {
      const next = target.kind === "overflow" ? target : { kind: "btn", id: target.id, after: afterMiddle(e) };
      if (drag.target?.kind !== next.kind || drag.target?.id !== next.id || drag.target?.after !== next.after) {
        drag.target = next;
        cx.notify();
      }
    }
  }

  finishBtnDrag(panelIds, cx) {
    const drag = this.btnDrag;
    this.btnDrag = null;
    if (!drag) return false;
    if (!drag.active) return false;
    this.ignoreClickUntil = Date.now() + 250;
    const prefs = loadToolbarPrefs();
    if (drag.target?.kind === "overflow") {
      const hidden = [...(prefs.hidden ?? []).filter((x) => x !== drag.id), drag.id];
      saveToolbarPrefs({ ...prefs, hidden });
    } else if (drag.target?.kind === "btn" && drag.target.id !== drag.id) {
      const { visible } = orderedPanels(panelIds, prefs);
      const ids = visible.map((d) => d.id).filter((x) => x !== drag.id);
      const to = ids.indexOf(drag.target.id);
      if (to >= 0) {
        ids.splice(to + (drag.target.after ? 1 : 0), 0, drag.id);
        const hidden = (prefs.hidden ?? []).filter((x) => x !== drag.id);
        saveToolbarPrefs({ order: [...ids, ...hidden], hidden });
      }
    }
    cx.notify();
    return true;
  }

  pinBack(id, cx) {
    const prefs = loadToolbarPrefs();
    const hidden = (prefs.hidden ?? []).filter((x) => x !== id);
    const order = (prefs.order ?? []).includes(id) ? prefs.order : [...(prefs.order ?? []), id];
    saveToolbarPrefs({ order, hidden });
    cx.notify();
  }

  unhideAll(cx) {
    const prefs = loadToolbarPrefs();
    saveToolbarPrefs({ ...prefs, hidden: [] });
    cx.notify();
  }

  // ---- Kalan / Taşan Sekmeler Popup (sekme sınırı ⋮) ----
  renderTabOverflow(cx) {
    const t = theme();
    const hi = bright(t);
    const space = spaces().find((s) => s.active);
    const allTabs = space?.tabs ?? [];
    const ps = panes();
    const overflowSet = new Set(shared(TAB_OVERFLOW_KEY) ?? props()?.overflowIds ?? []);
    const overflowTabs = allTabs.filter((c) => overflowSet.has(c.id));
    const listTabs = overflowTabs.length ? overflowTabs : allTabs;
    const title = overflowTabs.length
      ? `Kalan Sekmeler (${overflowTabs.length})`
      : `Tüm Sekmeler (${allTabs.length})`;
    const stop = (_e, cx) => cx.stop_propagation();

    const rowH = 32;
    const listH = listTabs.length ? Math.min(320, listTabs.length * (rowH + 2) + 4) : 44;

    return v_flex()
      .id("sero-tabs-tab-overflow")
      .w(260)
      .p(6)
      .gap(4)
      .bg(t.popover ?? t.chrome)
      .text_color(t.foreground)
      .child(
        h_flex().h(24).px(6).items_center().justify_between().flex_none()
          .child(div().text_size(11).font_semibold().text_color(t.muted).child(title))
          .when(Boolean(space), (el) => el.child(
            div().id("ov-tab-new").px(6).py(2).rounded(R).text_size(10.5).text_color(t.dim).cursor_pointer()
              .hover((s) => s.bg(t.hover).text_color(hi))
              .on_mouse_down("left", stop)
              .on_click((_e, cx) => {
                cx.stop_propagation();
                closeOverlay(props().overlay);
                openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 });
              })
              .child("+ Yeni")
          ))
      )
      .child(
        v_flex().id("tab-overflow-list").w_full().h(listH).gap(2).overflow_y_scrollbar().mode("always")
          .when(listTabs.length === 0, (el) => el.child(
            div().px(6).py(8).text_size(11.5).text_color(t.dim).child("Açık sekme yok.")
          ))
          .children(listTabs.map((c) => {
            const mine = ps.filter((p) => p.tab === c.id);
            const program = mine.find((p) => p.program?.agent)?.program ?? mine[0]?.program;
            const name = heading(c, ps, space) || program?.name || "Terminal";
            const on = c.active;
            return h_flex()
              .id(`ov-tab-${c.id}`)
              .w_full()
              .h(rowH)
              .px(8)
              .gap(8)
              .flex_none()
              .items_center()
              .rounded(R)
              .cursor_pointer()
              .bg(on ? t.selected : t.popover ?? t.chrome)
              .text_color(on ? hi : t.foreground)
              .hover((s) => s.bg(t.hover))
              .on_mouse_down("left", stop)
              .on_click((_e, cx) => {
                cx.stop_propagation();
                run("tab.select", { id: c.id });
                closeOverlay(props().overlay);
              })
              .child(program?.icon
                ? (program.tint ? svg(program.icon).size(14).flex_none().text_color(on ? hi : t.muted) : image(program.icon).size(14).flex_none())
                : svg(`${ICONS}/terminal.svg`).size(13).flex_none().text_color(on ? hi : t.muted))
              .child(div().flex_1().min_w(0).truncate().text_size(12.5).child(c.zoomed ? `${name} Z` : name))
              .when(c.status && c.status !== "idle", (el) => el.child(dot(t, c.status, 8)))
              .child(
                div()
                  .id(`ov-tab-close-${c.id}`)
                  .size(20)
                  .flex_none()
                  .flex()
                  .items_center()
                  .justify_center()
                  .rounded(R)
                  .text_color(t.dim)
                  .tooltip("Sekmeyi kapat")
                  .hover((s) => s.bg(t.input ?? t.selected).text_color(hi))
                  .on_mouse_down("left", stop)
                  .on_click((_e, cx) => {
                    cx.stop_propagation();
                    if (allTabs.length <= 1 && space) run("tab.new", { space: space.id });
                    run("tab.close", { id: c.id });
                    cx.notify();
                  })
                  .child(svg(`${ICONS}/x.svg`).size(12))
              );
          }))
      );
  }

  // ---- ⋮ Gizli Paneller Popup ----
  renderOverflow(cx) {
    const t = theme();
    const hi = bright(t);
    const root = layout(), panel = find(root, "panel"), body = find(root, "panel-body");
    const panelIds = new Set((body?.children ?? []).map((c) => c?.id).filter(Boolean));
    const prefs = loadToolbarPrefs();
    const { hidden } = orderedPanels(panelIds, prefs);
    const stop = (_e, cx) => cx.stop_propagation();

    const rowH = 32;
    const listH = hidden.length ? Math.min(260, hidden.length * (rowH + 2) + 4) : 44;

    return v_flex()
      .id("sero-tabs-overflow")
      .w(240)
      .p(6)
      .gap(4)
      .bg(t.popover ?? t.chrome)
      .text_color(t.foreground)
      .child(
        h_flex().h(24).px(6).items_center().justify_between().flex_none()
          .child(div().text_size(11).font_semibold().text_color(t.muted).child("Gizli Paneller"))
          .when(hidden.length > 0, (el) => el.child(
            div().id("unhide-all").px(6).py(2).rounded(R).text_size(10.5).text_color(t.dim).cursor_pointer()
              .hover((s) => s.bg(t.hover).text_color(hi))
              .on_mouse_down("left", stop)
              .on_click((_e, cx) => { cx.stop_propagation(); this.unhideAll(cx); closeOverlay(props().overlay); })
              .child("Tümünü göster")
          ))
      )
      .child(
        v_flex().id("overflow-list").w_full().h(listH).gap(2).overflow_y_scrollbar().mode("always")
          .when(hidden.length === 0, (el) => el.child(
            div().px(6).py(8).text_size(11.5).text_color(t.dim)
              .child("Gizli panel yok. Bir panel butonunu ⋮ üzerine sürükleyip gizleyebilirsin.")
          ))
          .children(hidden.map((d) => {
            const on = panel && !panel.hidden && body?.active === d.id;
            const iconPath = d.icon.includes("/") ? d.icon : `${ICONS}/${d.icon}.svg`;
            return h_flex()
              .id(`ov-${d.id}`)
              .w_full()
              .h(rowH)
              .px(8)
              .gap(8)
              .flex_none()
              .items_center()
              .rounded(R)
              .cursor_pointer()
              .bg(on ? t.selected : t.popover ?? t.chrome)
              .text_color(on ? hi : t.foreground)
              .hover((s) => s.bg(t.hover))
              .on_mouse_down("left", stop)
              .on_click((_e, cx) => {
                cx.stop_propagation();
                this.togglePanel(d.id, panel, body);
                closeOverlay(props().overlay);
              })
              .child(svg(iconPath).size(14).flex_none().text_color(on ? hi : t.muted))
              .child(div().flex_1().min_w(0).truncate().text_size(12.5).child(d.label))
              .child(
                div()
                  .id(`pin-${d.id}`)
                  .size(22)
                  .flex_none()
                  .flex()
                  .items_center()
                  .justify_center()
                  .rounded(R)
                  .text_color(t.dim)
                  .tooltip("Üst çubuğa geri sabitle")
                  .hover((s) => s.bg(t.input ?? t.selected).text_color(hi))
                  .on_mouse_down("left", stop)
                  .on_click((_e, cx) => {
                    cx.stop_propagation();
                    this.pinBack(d.id, cx);
                    if (hidden.length <= 1) closeOverlay(props().overlay);
                  })
                  .child(svg(`${ICONS}/pin.svg`).size(12))
              );
          }))
      );
  }

  render(cx) {
    const mode = props()?.mode;
    if (mode === "overflow") return this.renderOverflow(cx);
    if (mode === "tab-overflow") return this.renderTabOverflow(cx);

    this.detectProject(cx);
    const t = theme();
    const hi = bright(t);
    const space = spaces().find((p) => p.active);
    const shown = space?.tabs ?? [];
    const { visible: visibleTabs, overflow: overflowTabs } = partitionTabs(shown, this.tabAreaWidth);
    const overflowIds = overflowTabs.map((c) => c.id);
    const overflowKey = overflowIds.join(",");
    if (overflowKey !== this.lastOverflowKey) {
      this.lastOverflowKey = overflowKey;
      setShared(TAB_OVERFLOW_KEY, overflowIds);
    }

    const ps = panes();
    const stop = (_e, cx) => cx.stop_propagation();
    const lisa = isLisa(t);
    // Lisa: the bar carries one 3px rule and the folder tabs stand on it.
    const line = (el) => lisa ? el : el.border_b(1).border_color(t.border);
    const lisaHover = (el) => el.rounded_full().border_3().border_color("#00000000").hover((s) => s.bg(fill(t, 3)).border_color(t.border).text_color(onFill(t, 3)));
    const button = (id, child, action, tip) => div().id(id).size(28).flex_none().flex().items_center().justify_center().text_color(t.dim)
      .when(lisa, lisaHover).when(!lisa, (el) => el.rounded(R).hover((s) => s.bg(t.hover).text_color(hi))).when(Boolean(tip), (el) => el.tooltip(tip))
      .on_mouse_down("left", stop).on_click(action).child(child);

    const item = (c) => {
      const mine = ps.filter((p) => p.tab === c.id);
      const program = mine.find((p) => p.program?.agent)?.program ?? mine[0]?.program;
      const name = heading(c, ps, space) || program?.name || "Terminal";
      const on = c.active;
      const closable = on || this.hovered === c.id;
      const draggingSelf = this.tabDrag?.active && this.tabDrag.id === c.id;
      const dropHere = this.tabDrag?.active && this.tabDrag.target?.id === c.id && this.tabDrag.id !== c.id;

      const n = statusFill(c.status), ink = onFill(t, n);
      return h_flex().id(`tab-${c.id}`).relative().min_w(TAB_MIN_W).max_w(TAB_MAX_W).flex_none().pl(12).pr(8).gap(8).items_center().text_size(12.5)
        .when(lisa, (el) => el.h(on ? 36 : 30).rounded_t(10).border_t_3().border_l_3().border_r_3().border_color(t.border)
          .bg(fill(t, n)).text_color(ink).font_family(MONO).font_bold().text_size(11))
        .when(!lisa, (el) => el.h_full().border_r(1).border_color(t.border)
          .when(on, (el) => el.bg(t.background).text_color(t.foreground))
          .when(!on, (el) => line(el).bg(t.chrome).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.muted))))
        .when(draggingSelf, (el) => el.opacity(0.4))
        .on_hover((over, cx) => {
          if (over) this.hovered = c.id;
          else if (this.hovered === c.id) this.hovered = null;
          cx.notify();
        })
        .on_mouse_down("left", (e, cx) => this.beginTabDrag(c, e, cx))
        .on_mouse_move((e, cx) => this.hoverTabDrag(c.id, e, cx))
        .on_mouse_up("left", (e, cx) => { cx.stop_propagation(); this.finishTabDrag(space, c.id, cx); })
        .on_mouse_down("right", () => openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }))
        .child(program?.icon
          ? (program.tint ? svg(program.icon).size(14).flex_none().text_color(lisa ? ink : on ? t.foreground : t.dim) : image(program.icon).size(14).flex_none())
          : svg(`${ICONS}/terminal.svg`).size(13).flex_none())
        .child(div().flex_shrink(1).min_w(0).truncate().child(lisa ? (c.zoomed ? `${name} Z` : name).toUpperCase() : c.zoomed ? `${name} Z` : name))
        .when(!lisa && c.status && c.status !== "idle", (el) => el.child(dot(t, c.status, 9)))
        .child(div().flex_1())
        .child(div().id(`close-${c.id}`).size(20).flex_none().flex().items_center().justify_center().rounded(lisa ? 10 : R).text_color(lisa ? ink : t.dim)
          .when(!closable, (el) => el.opacity(0))
          .when(closable, (el) => el.hover((s) => lisa ? s.bg(ink).text_color(fill(t, n)) : s.bg(t.input).text_color(hi)))
          .when(closable, (el) => el
            .on_mouse_down("left", stop).on_click((_e, cx) => {
              cx.stop_propagation();
              // Son sekme kapanınca space de kapanmasın: önce boş yeni sekme aç, sonra bunu kapat.
              if (shown.length <= 1) run("tab.new", { space: space.id });
              run("tab.close", { id: c.id });
            }))
          .child(svg(`${ICONS}/x.svg`).size(12)))
        .when(dropHere, (el) => el.child(dropLine(t, this.tabDrag.target.after)));
    };

    const root = layout(), sidebar = find(root, "sidebar"), w = window();
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(0, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 0;
    const panel = find(root, "panel"), body = find(root, "panel-body");
    const panelIds = new Set((body?.children ?? []).map((c) => c?.id).filter(Boolean));
    const enabled = PANEL_DEFS.map((d) => d.id).filter((id) => panelIds.has(id));
    this.syncPanel(space, panel, body, enabled);

    const prefs = loadToolbarPrefs();
    const { visible: visiblePanels, hidden: hiddenPanels } = orderedPanels(panelIds, prefs);

    const panelButton = (def) => {
      const { id, label, icon } = def;
      const on = panel && !panel.hidden && body?.active === id;
      const draggingSelf = this.btnDrag?.active && this.btnDrag.id === id;
      const dropHere = this.btnDrag?.active && this.btnDrag.target?.kind === "btn" && this.btnDrag.target.id === id && this.btnDrag.id !== id;
      return h_flex().id(`panel-${id}`).relative().h(28).px(10).gap(6).flex_none().items_center()
        .when(lisa, (el) => el.h(32).px(12).rounded_full().border_3().border_color(t.border).font_medium().text_size(13)
          .bg(on ? fill(t, 5) : t.canvas).text_color(on ? onFill(t, 5) : t.foreground).hover((s) => on ? s : s.bg(fill(t, 3)).text_color(onFill(t, 3))))
        .when(!lisa, (el) => el.rounded(R).text_size(12.5).border(1).border_color(on ? t.selected : t.chrome).bg(on ? t.selected : t.chrome).text_color(on ? hi : t.muted)
          .hover((s) => s.bg(t.hover).text_color(hi)))
        .when(draggingSelf, (el) => el.opacity(0.4))
        .tooltip(`${label} · Sıralamak için sürükle, gizlemek için ⋮ üzerine bırak`)
        .on_mouse_down("left", (e, cx) => this.beginBtnDrag(id, e, cx))
        .on_mouse_move((e, cx) => this.hoverBtnDrag({ kind: "btn", id }, e, cx))
        .on_mouse_up("left", (e, cx) => { cx.stop_propagation(); this.finishBtnDrag(panelIds, cx); })
        .on_click((_e, cx) => {
          cx.stop_propagation();
          if (this.finishBtnDrag(panelIds, cx)) return;
          if (Date.now() < this.ignoreClickUntil) return;
          this.togglePanel(id, panel, body);
        })
        .child(svg(icon.includes("/") ? icon : `${ICONS}/${icon}.svg`).size(14))
        .child(label)
        .when(dropHere, (el) => el.child(dropLine(t, this.btnDrag.target.after)));
    };

    const dropOnNewTab = this.tabDrag?.active && this.tabDrag.target?.id === "__end__";
    const dropOnOverflow = this.btnDrag?.active && this.btnDrag.target?.kind === "overflow";

    return h_flex().size_full().min_w(0).items_center().bg(lisa ? t.canvas : t.chrome)
      .when(lisa, (el) => el.border_b_3().border_color(t.border))
      .on_mouse_up("left", (_e, cx) => {
        if (this.tabDrag) this.finishTabDrag(space, null, cx);
        if (this.btnDrag) this.finishBtnDrag(panelIds, cx);
      })
      .when(lightsPadding > 0, (el) => el.child(line(div().w(lightsPadding).h_full().flex_none())))
      .child(
        h_flex()
          .id("tab-area")
          .flex_1()
          .min_w(0)
          .h_full()
          .overflow_hidden()
          .when(lisa, (el) => el.items_end().gap(4).pl(8))
          .on_size_change((size, cx) => {
            if (Math.abs(size.width - this.tabAreaWidth) > 4) {
              this.tabAreaWidth = size.width;
              cx.notify();
            }
          })
          .children(visibleTabs.map(item))
          .child(
            line(h_flex().id("tab-new-slot").relative().h_full().px(4).items_center().flex_none().when(lisa, (el) => el.self_center()))
              .on_mouse_move((e, cx) => this.hoverTabDrag("__end__", e, cx, true))
              .on_mouse_up("left", (e, cx) => {
                if (this.tabDrag?.active) { cx.stop_propagation(); this.finishTabDrag(space, null, cx); }
              })
              .when(dropOnNewTab, (el) => el.child(dropLine(t, false)))
              .child(button("tab-new", svg(`${ICONS}/plus.svg`).size(14), () => {
                if (Date.now() < this.ignoreClickUntil) return;
                openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 });
              }, "Yeni sekme"))
          )
          .child(line(div().flex_1().min_w(0).h_full()))
          .child(
            line(h_flex().id("tab-overflow-slot").h_full().px(4).items_center().flex_none().when(!lisa, (el) => el.border_r(1).border_color(t.border)))
              .child(
                h_flex()
                  .id("tab-overflow-btn")
                  .h(28)
                  .px(overflowTabs.length ? 7 : 6)
                  .gap(4)
                  .flex_none()
                  .items_center()
                  .justify_center()
                  .cursor_pointer()
                  .when(lisa, (el) => lisaHover(el).bg(overflowTabs.length ? fill(t, 3) : t.canvas).text_color(overflowTabs.length ? onFill(t, 3) : t.muted))
                  .when(!lisa, (el) => el.rounded(R).bg(overflowTabs.length ? t.selected : t.chrome)
                    .text_color(overflowTabs.length ? hi : t.dim)
                    .hover((s) => s.bg(t.hover).text_color(hi)))
                  .tooltip(overflowTabs.length
                    ? `Kalan sekmeler (${overflowTabs.length})`
                    : `Tüm sekmeler (${shown.length})`)
                  .on_mouse_down("left", stop)
                  .on_click((_e, cx) => {
                    cx.stop_propagation();
                    openOverlay({ mod: "sero-tabs", kind: "popup", width: 260, props: { mode: "tab-overflow", overflowIds } });
                  })
                  .child(svg(`${ICONS}/more-vertical.svg`).size(14))
                  .when(overflowTabs.length > 0, (el) => el.child(
                    div().text_size(10.5).font_semibold().text_color(lisa ? onFill(t, 3) : hi).child(`+${overflowTabs.length}`)
                  ))
              )
          )
      )
      .child(line(h_flex().h_full().flex_none().pl(4).pr(6).gap(2).items_center())
        .when(Boolean(this.project), (el) => el.child(runControl(t, R, this.project, { stop })).child(div().w(4).flex_none()))
        .children(visiblePanels.map(panelButton))
        .child(
          h_flex()
            .id("panel-overflow")
            .relative()
            .h(28)
            .px(hiddenPanels.length ? 7 : 6)
            .gap(4)
            .flex_none()
            .items_center()
            .justify_center()
            .rounded(lisa ? 16 : R)
            .when(lisa, (el) => el.border_3())
            .when(!lisa, (el) => el.border(1))
            .border_color(dropOnOverflow ? t.accent : lisa ? "#00000000" : t.chrome)
            .bg(dropOnOverflow ? (lisa ? fill(t, 5) : t.selected) : lisa ? t.canvas : t.chrome)
            .text_color(dropOnOverflow ? hi : hiddenPanels.length ? t.foreground : t.dim)
            .cursor_pointer()
            .tooltip(hiddenPanels.length
              ? `Gizli paneller (${hiddenPanels.length}) · Gizlemek için panel butonunu buraya sürükle`
              : "Gizlemek için bir panel butonunu buraya sürükle")
            .hover((s) => s.bg(t.hover).text_color(hi))
            .on_mouse_down("left", stop)
            .on_mouse_move((e, cx) => this.hoverBtnDrag({ kind: "overflow" }, e, cx))
            .on_mouse_up("left", (e, cx) => {
              if (this.btnDrag?.active) { cx.stop_propagation(); this.finishBtnDrag(panelIds, cx); }
            })
            .on_click((_e, cx) => {
              cx.stop_propagation();
              if (this.finishBtnDrag(panelIds, cx)) return;
              if (Date.now() < this.ignoreClickUntil) return;
              openOverlay({ mod: "sero-tabs", kind: "popup", width: 240, props: { mode: "overflow" } });
            })
            .child(svg(`${ICONS}/more-vertical.svg`).size(14))
            .when(hiddenPanels.length > 0, (el) => el.child(
              div().text_size(10.5).font_semibold().text_color(t.muted).child(String(hiddenPanels.length))
            ))
        )
        .when(window()?.buttons, (el) => el.child(button("minimize", svg(`${ICONS}/minus.svg`).size(14), () => run("window.minimize")))
          .child(button("maximize", svg(`${ICONS}/square.svg`).size(12), () => run("window.maximize")))
          .child(button("close-window", svg(`${ICONS}/x.svg`).size(14), () => run("window.close")))));
  }
}
