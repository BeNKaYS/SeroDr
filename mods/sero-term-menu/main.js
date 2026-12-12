// Sero Sağ-Tık Menüsü: Seçili dosya adını Sero Okuyucu'da açar + Türkçe terminal bölme menüsü.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, props, closeOverlay, theme, keys, terminals, panes, setShared } from "herdr";

function shortcut(name, args) {
  const want = args?.direction ? `${name}:${args.direction}` : name;
  const hit = (keys() ?? []).find((k) => k.command === want);
  return hit?.key ?? "";
}

function menuItems(p) {
  const tg = p?.target ?? {};
  const all = terminals() ?? [];
  const term = all.find((t) => t.address === tg.terminal);
  const parent = term?.parent && all.find((t) => t.address === term.parent);
  const toProgram = term?.labels?.["herdr.right-click"] === "program";
  const paneObj = (panes() ?? []).find((pane) => pane.pane === tg.pane);
  const inTab = Boolean(paneObj);
  const hasSelection = Boolean(term?.selection);

  return [
    {
      label: hasSelection ? "Seçili Dosyayı Oku" : "Dosya Oku (Sero Okuyucu)",
      icon: "file-text",
      action: "sero.read",
      args: { terminal: tg.terminal, cwd: paneObj?.cwd || null, hasSelection },
      accent: true,
    },
    { label: "Kopyala", icon: "files", action: "terminal.copy", args: {} },
    { label: "Yapıştır", icon: "square-pen", action: "terminal.paste", args: {} },
    { sep: true },
    ...(inTab
      ? [
          { label: "Yeniden Adlandır", icon: "square-pen", action: "pane.rename", args: { pane: tg.pane } },
          { label: "Sağa Böl", icon: "panel-right", action: "pane.split", args: { direction: "right", pane: tg.pane } },
          { label: "Aşağı Böl", icon: "panel-bottom", action: "pane.split", args: { direction: "down", pane: tg.pane } },
          { label: "Yakınlaştır", icon: "square", action: "pane.zoom", args: { pane: tg.pane } },
        ]
      : []),
    ...(term
      ? [
          toProgram
            ? { label: "Herdr sağ-tık menüsünü kullan", icon: "terminal", action: "terminal.right_click", args: { terminal: term.address, to: "menu" } }
            : { label: "Sağ tıkı programa gönder", icon: "terminal", action: "terminal.right_click", args: { terminal: term.address, to: "program" } },
        ]
      : []),
    ...(parent ? [{ label: `Geri gönder: ${parent.name || parent.address}`, icon: "terminal", action: "terminal.park", args: { terminal: term.address } }] : []),
    ...(inTab ? [{ sep: true }, { label: "Bölmeyi Kapat", icon: "x", action: "pane.close", args: { pane: tg.pane }, danger: true }] : []),
  ];
}

export default class SeroTermMenu extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.selected = 0;
  }

  close() {
    closeOverlay(props()?.overlay);
  }

  trigger(item, cx) {
    if (!item || item.sep) return;
    if (item.action === "sero.read") {
      const { cwd, hasSelection } = item.args ?? {};
      if (hasSelection) run("terminal.copy");
      this.close();
      cx.spawn(async (cx) => {
        if (hasSelection) await cx.sleep(70);
        const clip = safeClip(cx) || "";
        setShared("sero-reader.request", { query: clip, cwd });
        run("mod.open", { name: "sero-reader" });
      });
      return;
    }
    this.close();
    run(item.action, item.args);
  }

  render() {
    const t = theme();
    const list = menuItems(props());
    const clickable = list.filter((x) => !x.sep);
    if (this.selected >= clickable.length) this.selected = 0;

    return v_flex()
      .id("sero-term-menu")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "escape") this.close();
        else if (e.key === "down") {
          this.selected = (this.selected + 1) % clickable.length;
          cx.notify();
        } else if (e.key === "up") {
          this.selected = (this.selected - 1 + clickable.length) % clickable.length;
          cx.notify();
        } else if (e.key === "enter") {
          this.trigger(clickable[this.selected], cx);
        }
      })
      .w(248)
      .p(6)
      .gap(2)
      .rounded(10)
      .bg(t.surface)
      .border(1)
      .border_color(t.border)
      .shadow_lg()
      .children(
        list.map((item, idx) => {
          if (item.sep) return div().h(1).my(3).mx(6).bg(t.border);
          const ci = clickable.indexOf(item);
          const on = ci === this.selected;
          const sc = shortcut(item.action, item.args);
          return h_flex()
            .id(`stm-${idx}`)
            .px(8)
            .py(6)
            .gap(8)
            .items_center()
            .rounded(6)
            .cursor_pointer()
            .bg(on ? t.selected : t.surface)
            .text_color(item.danger ? t.blocked : item.accent ? t.accent : t.foreground)
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => this.trigger(item, cx))
            .child(svg(`mods/workspace-chrome/${item.icon}.svg`).size(14).flex_none())
            .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_medium().child(item.label))
            .when(Boolean(sc), (el) => el.child(div().text_size(11).text_color(t.dim).child(sc)));
        }),
      );
  }
}

// Pano okuma izni olmayan ortamlarda (herdr-app check) hata yerine undefined döner.
function safeClip(cx) {
  try { return cx.read_from_clipboard(); } catch { return undefined; }
}
