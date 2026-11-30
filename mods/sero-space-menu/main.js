// Sero Alan Sağ Tık Menüsü: Herdr space menüsü + kart ikonu seçme / kaldırma.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, props, closeOverlay, openOverlay, theme, keys, spaces, panes, exec, shared, setShared } from "herdr";

const SPACE_ICONS_KEY = "sero.space.icons";
const SPACE_ICON_REQ_KEY = "sero.space.icon.req";

function place(s) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return panes().find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}

async function checkout(folder, on) {
  const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: folder, on });
  const common = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: folder, on });
  if (top.code !== 0 || common.code !== 0) return null;
  return common.stdout.trim() === `${top.stdout.trim()}/.git` ? "main" : "linked";
}

function items(p, git, hasIcon) {
  const tg = p?.target ?? {};
  if (p?.mode === "new") return [
    ["Yeni Alan", "space.new", {}],
    ["Yeni Çalışma Ağacı…", "worktree", { space: tg.id, folder: tg.folder, action: "new" }, Boolean(tg.id)],
    ["Çalışma Ağacı Aç…", "worktree", { space: tg.id, folder: tg.folder, action: "open" }, Boolean(tg.id)],
  ];
  return [
    ["Yeniden adlandır", "space.rename", { id: tg.id }],
    ["İkon seç…", "sero.icon.pick", { id: tg.id }],
    ...(hasIcon ? [["İkonu kaldır", "sero.icon.clear", { id: tg.id }]] : []),
    ...(git ? [["Yeni worktree", "worktree", { space: tg.id, action: "new" }], ["Worktree aç", "worktree", { space: tg.id, action: "open" }]] : []),
    ...(git === "linked" ? [["Worktree kaldır", "worktree", { space: tg.id, action: "remove" }]] : []),
    ["Kapat", "space.close", { id: tg.id }],
  ];
}

function menuIcon(command) {
  if (command === "space.new") return "mods/workspace-chrome/plus.svg";
  if (command === "sero.icon.pick") return "mods/workspace-chrome/files.svg";
  if (command === "sero.icon.clear") return "mods/workspace-chrome/x.svg";
  const name = command.endsWith(".close")
    ? "x"
    : command.endsWith(".rename")
      ? "square-pen"
      : command === "worktree"
        ? "git-branch"
        : "terminal";
  return `mods/workspace-chrome/${name}.svg`;
}

function shortcut(name, args) {
  if (name.startsWith("sero.")) return "";
  const value = args && Object.values(args)[0];
  const k = keys().find((b) => b.section === "global" && (b.action === name || b.action === `${name}:${value}`));
  return k ? k.keys : "";
}

export default class SeroSpaceMenu extends View {
  init(_props, cx) {
    this.at = 0;
    this.git = null;
    this.folder = null;
    this.handle = cx.focus_handle();
    this.handle.focus();
    const p = props();
    const space = spaces().find((s) => s.id === p?.target?.id);
    this.folder = space ? place(space) : null;
    if (p?.mode === "new") return;
    if (this.folder) {
      cx.spawn(async (cx) => {
        this.git = await checkout(this.folder, space.machine).catch(() => null);
        cx.notify();
      });
    }
  }

  hasCustomIcon() {
    const id = props()?.target?.id;
    const map = shared(SPACE_ICONS_KEY) ?? {};
    return Boolean(id && map[id]);
  }

  choose(i, _cx) {
    const p = props();
    const it = items(p, this.git, this.hasCustomIcon())[i];
    if (!it || it[3] === false) return;
    closeOverlay(p?.overlay);
    if (it[1] === "sero.icon.pick") {
      setShared(SPACE_ICON_REQ_KEY, { type: "pick", id: it[2].id, folder: this.folder, at: Date.now() });
    } else if (it[1] === "sero.icon.clear") {
      setShared(SPACE_ICON_REQ_KEY, { type: "clear", id: it[2].id, at: Date.now() });
    } else if (it[1] === "worktree") {
      openOverlay({
        mod: "worktree",
        kind: "dialog",
        ...(it[2].action === "open" ? { width: 560, height: 480 } : { width: 440, height: 260 }),
        props: it[2],
      });
    } else {
      run(it[1], it[2]);
    }
  }

  render() {
    const t = theme();
    const list = items(props(), this.git, this.hasCustomIcon());
    return v_flex()
      .id("sero-space-menu")
      .track_focus(this.handle)
      .w_full()
      .min_h(0)
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (this.at + 1) % list.length;
        else if (e.key === "up") this.at = (this.at + list.length - 1) % list.length;
        else if (e.key === "enter") this.choose(this.at, cx);
        else if (e.key === "escape") closeOverlay(props()?.overlay);
        else return;
        cx.notify();
      })
      .children(
        list.map((it, i) =>
          v_flex()
            .when(
              i > 0 && (it[1].endsWith(".close") || (it[1] === "worktree" && list[i - 1][1] !== "worktree")),
              (el) => el.child(div().mx(7).my(4).h(1).bg(t.border)),
            )
            .child(
              h_flex()
                .id(`smi-${i}`)
                .h(31)
                .px(8)
                .gap(9)
                .rounded(7)
                .items_center()
                .justify_between()
                .text_color(it[3] === false ? t.dim : it[1].endsWith(".close") ? t.blocked : t.foreground)
                .when(i === this.at, (el) => el.bg(t.selected))
                .hover((s) => s.bg(t.hover))
                .on_click((_e, cx) => this.choose(i, cx))
                .child(svg(menuIcon(it[1])).size(14).flex_none().text_color(it[1].endsWith(".close") ? t.blocked : t.muted))
                .child(div().flex_1().child(it[0]))
                .child(div().text_size(11).text_color(t.dim).child(shortcut(it[1], it[2]))),
            ),
        ),
      );
  }
}
