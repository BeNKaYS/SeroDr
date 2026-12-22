import * as fs from "fs/promises";
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, agents, theme, run, window, keys, settings, appHome } from "herdr";

// Terminal (chat) text size: written to settings.json, which every layout without its own font_size follows.
const MIN = 10, MAX = 28;
import { MONO, chip, STATUS_FILL, upper } from "./lisa.js";

export default class WorkspaceStatus extends View {
  // The palette key as actually bound, not a hardcoded one; without a
  // binding the hint stays useful ("commands") instead of lying.
  hint(t) {
    const mac = window()?.platform === "macos";
    const mod = { cmd: mac ? "⌘" : "Ctrl+", ctrl: mac ? "⌃" : "Ctrl+", shift: mac ? "⇧" : "Shift+", alt: mac ? "⌥" : "Alt+", option: mac ? "⌥" : "Alt+" };
    const b = keys().find((k) => k.section === "global" && k.action === "app.palette");
    const parts = b && b.keys.endsWith("--") ? [...b.keys.slice(0, -2).split("-"), "-"] : b?.keys.split("-");
    const key = parts && parts.map((p) => mod[p.toLowerCase()] ?? p.toUpperCase()).join("");
    return key ? `${key}  komutlar` : "komutlar";
  }

  async setSize(n) {
    n = Math.max(MIN, Math.min(MAX, n));
    const file = `${appHome()}/settings.json`;
    let d = {};
    try { d = JSON.parse(await fs.readFile(file)); } catch {}
    if (d.font_size === n) return;
    d.font_size = n;
    await fs.writeFile(file, JSON.stringify(d, null, 2) + "\n");
  }

  sizeControl(t) {
    const size = Math.round(settings().font_size ?? 14);
    const btn = (id, text, n, off) => div().id(id).h(20).px(8).rounded_full().border_2().border_color(t.border)
      .flex().items_center().justify_center()
      .when(off, el => el.opacity(0.4))
      .when(!off, el => el.cursor_pointer().hover(s => s.bg(t.fill_3 ?? t.hover).text_color(t.on_fill ?? t.foreground)).on_click(() => this.setSize(n)))
      .child(text);
    return h_flex().gap(4).items_center()
      .child(btn("font-down", "A−", size - 1, size <= MIN))
      .child(div().id("font-reset").min_w(28).flex().justify_center().cursor_pointer().hover(s => s.text_color(t.foreground)).on_click(() => this.setSize(14)).child(`${size}`))
      .child(btn("font-up", "A+", size + 1, size >= MAX));
  }

  render() {
    const t = theme();
    const space = spaces().find(s => s.active);
    const list = agents();
    const count = (s) => list.filter(a => a.status === s).length;
    // Names (machine, branch) keep plain capitals; fixed Turkish words take upper().
    const label = (icon, text, tr = false) => h_flex().gap(4).items_center().child(svg(`mods/lisa-workspace-status/${icon}.svg`).size(13)).child(tr ? upper(text) : String(text).toUpperCase());
    const counts = h_flex().gap(4).items_center().child(`${list.length} AJAN`);
    for (const s of ["working", "blocked", "done"]) {
      const n = count(s);
      if (n > 0) counts.child(chip(t, `${n} ${{ working: "çalışıyor", blocked: "onay bekliyor", done: "bitti" }[s]}`, STATUS_FILL[s]).h(20).px(8).text_size(10));
    }
    return h_flex().size_full().px(16).gap(16).items_center().bg(t.chrome).border_t_3().border_color(t.border)
      .font_family(MONO).font_bold().text_size(11).text_color(t.muted)
      .child(space?.machine ? label("server", space.machine) : label("monitor", "Bu bilgisayar", true))
      .when(Boolean(space?.branch), el => el.child(label("branch", space.branch)))
      .child(counts)
      .child(div().flex_1())
      .child(this.sizeControl(t))
      .child(div().id("palette").cursor_pointer().hover(s => s.text_color(t.foreground)).on_click(() => run("app.palette")).child(upper(this.hint(t))));
  }
}
