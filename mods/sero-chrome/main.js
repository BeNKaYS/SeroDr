// Sero Chrome: Orijinal Herdr kenar çubuğu üst/alt yapısının Türkçe ve SeroBetterSetting bağlantılı hâli.
import * as fs from "fs/promises";
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, checking, closeOverlay, exec, readTextFile, theme, run, props, window, shared, setShared, updates, layout, openOverlay, focused, panes, agents } from "herdr";

import { watchBossPlacement, stopBossPlacement } from "./boss-placement.js";
import { DISPLAY, fill, onFill } from "./lisa.js";

// Lisa look when the theme carries Lisa fills (lisa-day / lisa-dusk).
const isLisa = (t) => Boolean(t.fill_1);

const isHerdrLayoutFile = (name) => /^(win98|terminals|main|main-edited(?:-\d+)?)\.(json|svg)$/i.test(name);

function syncHerdrLayouts(cx) {
  if (checking()) return;
  cx.spawn(async () => {
    const root = appHome();
    let hide = true;
    try {
      const raw = await readTextFile(`${root}/mods/sero-chrome/mod.json`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.settings?.hideHerdrLayouts === false) hide = false;
      }
    } catch {}
    if (!hide) return;
    const layoutsDir = `${root}/layouts`;
    const disabledDir = `${root}/layouts-disabled`;
    try {
      const entries = await fs.readdir(layoutsDir, { withFileTypes: true });
      const targets = entries.filter((e) => !e.isDirectory() && isHerdrLayoutFile(e.name)).map((e) => e.name);
      if (targets.length) {
        await fs.mkdir(disabledDir, { recursive: true });
        for (const name of targets) {
          try {
            const content = await fs.readFile(`${layoutsDir}/${name}`);
            await fs.writeFile(`${disabledDir}/${name}`, content);
            await fs.unlink(`${layoutsDir}/${name}`);
          } catch {}
        }
      }
    } catch {}
    try { await fs.unlink(`${root}/themes/win98.json`); } catch {}
    try { await fs.unlink(`${root}/themes/atom-one-dark.json`); } catch {} // Herdr writes it back on every start
    try {
      if (await fs.exists(`${root}/mods/win98`)) {
        await exec("/bin/rm", ["-rf", "--", `${root}/mods/win98`], { timeout: 5000 });
      }
    } catch {}
  });
}

const ICONS = "mods/workspace-chrome";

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

function toggleKaralaSero() {
  const openId = shared("karala-sero.openOverlay");
  if (openId) {
    setShared("karala-sero.openOverlay", null);
    closeOverlay(openId);
  } else {
    run("mod.open", { name: "karala-sero" });
  }
}

function toggleSeroPane() {
  const openId = shared("sero-pane.openOverlay");
  if (openId) {
    setShared("sero-pane.openOverlay", null);
    closeOverlay(openId);
    return;
  }
  const f = focused();
  const ps = panes() ?? [];
  let p = f?.pane ? ps.find((x) => x.pane === f.pane) : null;
  if (p && !p.terminal) p = ps.find((x) => x.tab === p.tab && x.terminal) ?? null;
  if (!p && f?.terminal) p = ps.find((x) => x.terminal === f.terminal) ?? null;
  if (!p) p = ps.find((x) => x.terminal && (x.status === "working" || x.status === "blocked")) ?? ps.find((x) => x.terminal) ?? null;
  const terminal = p?.terminal ?? f?.terminal ?? null;
  const name = p
    ? (p.name || ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || "kabuk")
    : "Arka Plan İşlemleri";
  const id = openOverlay({
    mod: "sero-pane",
    kind: "window",
    key: "sero-pane-inspector",
    width: 500,
    height: 560,
    props: {
      mode: "inspector",
      kind: "window",
      pane: p?.pane ?? null,
      terminal,
      cwd: p?.cwd ?? f?.cwd ?? null,
      app: p?.app ?? null,
      programKey: p?.program?.key ?? null,
      programName: name,
      scope: terminal ? "pane" : "all",
    },
  });
  if (id) setShared("sero-pane.openOverlay", id);
}

export default class SeroChrome extends View {
  init(_p, cx) {
    if (props()?.footer) {
      if (!checking() && shared("karala-sero.openOverlay")) {
        setShared("karala-sero.openOverlay", null);
      }
      if (!checking() && shared("sero-pane.openOverlay")) {
        setShared("sero-pane.openOverlay", null);
      }
      this.bossPlacement = watchBossPlacement(cx);
      syncHerdrLayouts(cx);
    }
  }
  close() { stopBossPlacement(this.bossPlacement); }
  button(id, label, action, tip = null) {
    const t = theme();
    const lisa = isLisa(t);
    return div().id(id).size(lisa ? 28 : 26).flex_none().flex().items_center().justify_center()
      .when(lisa, (el) => el.rounded_full().border_3().border_color("#00000000").hover((s) => s.bg(fill(t, 3)).border_color(t.border).text_color(onFill(t, 3))))
      .when(!lisa, (el) => el.rounded(6).hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .text_color(t.muted)
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(label);
  }

  render() {
    const t = theme();
    const collapsed = narrow();
    const lisaBrand = isLisa(t);
    if (props()?.footer) {
      const lisa = isLisa(t);
      const iconBtn = (id, icon, tip, action) => div().id(id).relative().size(28).flex_none().flex().items_center().justify_center()
        .when(lisa, (el) => el.rounded_full().border_3().border_color("#00000000").hover((s) => s.bg(fill(t, 3)).border_color(t.border).text_color(onFill(t, 3))))
        .when(!lisa, (el) => el.rounded(6).hover((s) => s.bg(t.hover).text_color(t.foreground)))
        .text_color(t.muted).cursor_pointer()
        .tooltip(tip)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(action)
        .child(svg(icon.includes("/") ? icon : `${ICONS}/${icon}.svg`).size(15));
      const ready = lisa
        ? div().absolute().top(0).right(0).size(9).rounded_full().border_2().border_color(t.border).bg(fill(t, 3))
        : div().absolute().top(4).right(4).size(6).rounded_full().bg(t.accent);
      const karalaOpen = Boolean(shared("karala-sero.openOverlay"));
      const karalaHasText = Boolean(shared("karala-sero.hasText"));
      const paneOpen = Boolean(shared("sero-pane.openOverlay"));
      const liveAgents = agents() ?? [];
      const workingCount = liveAgents.filter((a) => a.status === "working").length;
      const blockedCount = liveAgents.filter((a) => a.status === "blocked").length;
      const busyCount = workingCount + blockedCount;
      const paneDotColor = blockedCount > 0 ? t.blocked : workingCount > 0 ? t.working : null;
      const paneTip = paneOpen
        ? "Sero Panel — İşlem İzleyiciyi Kapat"
        : busyCount > 0
          ? `Sero Panel — Arka Plan İşlemleri (${busyCount} aktif)`
          : "Sero Panel — Arka Plan İşlem İzleyici";
      return h_flex().size_full().bg(t.chrome).when(lisa, (el) => el.border_t_3()).when(!lisa, (el) => el.border_t(1)).border_color(t.border).px(6).gap(3).items_center()
        .when(collapsed, (el) => el.px(0).justify_center())
        .child(iconBtn("sero-better-setting", "layers", "SeroBetterSetting (⌘⌥,)", () => run("mod.open", { name: "sero-better-setting" })))
        .when(!collapsed, (el) => el
          .child(iconBtn("settings", "settings", "Herdr Ayarları", () => run("app.settings"))
            .when(Boolean(updates().app.ready), (b) => b.child(ready)))
          .child(iconBtn("sero-browser", "mods/sero-browser/globe.svg", "Sero Browser — Ajan Tarayıcıları", () => run("mod.open", { name: "sero-browser" })))
          .child(iconBtn("sero-boss", "mods/sero-boss/boss.svg", "Sero Boss — Ajan Ofisi", () => run("mod.open", { name: "sero-boss" })))
          .child(iconBtn("sero-pane", "mods/sero-pane/icons/activity.svg", paneTip, toggleSeroPane)
            .when(paneOpen, (b) => lisa ? b.bg(fill(t, 5)).border_color(t.border).text_color(onFill(t, 5)) : b.bg(t.selected).text_color(t.foreground))
            .when(Boolean(paneDotColor), (b) => b.child(div().absolute().top(4).right(4).size(6).rounded_full().bg(paneDotColor))))
          .child(iconBtn("sero-lichess", "mods/sero-lichess/icon.svg", "Sero Satranç — Lichess", () => run("mod.open", { name: "sero-lichess" }))
            .when(Boolean(shared("sero-lichess")?.myTurn || shared("sero-lichess")?.challenges), (b) => b.child(ready)))
          .child(iconBtn(
            "karala-sero",
            "mods/karala-sero/icon.svg",
            karalaOpen ? "Karala-Sero — Kapat (notlar korunur)" : "Karala-Sero — Karalama Defteri (Aç / Kapat)",
            toggleKaralaSero,
          )
            .when(karalaOpen, (b) => lisa ? b.bg(fill(t, 5)).border_color(t.border).text_color(onFill(t, 5)) : b.bg(t.selected).text_color(t.foreground))
            .when(karalaHasText, (b) => b.child(ready)))
          .child(iconBtn("machine", "plus", "Makine ekle", () => run("mod.open", { name: "machine-add" }))));
    }
    return h_flex().size_full().bg(t.chrome).pl(collapsed ? 6 : 14).pr(10).gap(4).items_center().text_size(13.5)
      .when(window()?.platform === "macos" && !window()?.fullscreen && !collapsed, (el) => el.pl(76))
      .when(!collapsed, (el) => el.child(h_flex().flex_1().gap(8).items_center()
        .when(lisaBrand, (b) => b
          .child(image("frame/welcome/herdr.png").size(24).rounded_full().border_3().border_color(t.border))
          .child(div().font_family(DISPLAY).text_size(20).text_color(t.foreground).child("SERODR")))
        .when(!lisaBrand, (b) => b
          .child(image("frame/welcome/herdr.png").size(20).rounded(5))
          .child(div().font_semibold().text_color(t.foreground).child("SeroDr")))))
      .when(!collapsed, (el) => el.child(this.button("search", svg(`${ICONS}/search.svg`).size(15), () => run("mod.open", { name: "picker" }), "Ara")))
      .when(!(collapsed && window()?.platform === "macos"), (el) => el.child(this.button("sidebar-toggle", svg(`${ICONS}/sidebar.svg`).size(15), toggleSidebar, "Kenar çubuğunu aç/kapat")));
  }
}
