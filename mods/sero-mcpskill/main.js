import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { appHome, exec, theme, shared, setShared } from "herdr";

// Beceriler & MCP paneli (sero-mcpskill): ~/.claude/skills (ve skills-pasif) ile ~/.claude.json MCP sunucularını listeler ve aç-kapa yapar.
const MONO = "JetBrains Mono, Geist Mono, monospace";
const CACHE_KEY = "sero-mcpskill.data";
const REFRESH_MS = 120000;
const MCP_ICON = "mods/sero-mcpskill/mcp.svg";

const FILTERS = [
  ["all", "Hepsi"],
  ["active", "Aktif"],
  ["passive", "Pasif"],
];

export default class SeroMcpSkill extends View {
  init(_props, cx) {
    this.loading = false;
    this.error = null;
    this.width = 340;
    this.tab = "skills";
    this.filter = "all";
    this.query = "";
    this.confirm = null;
    this.acting = null;
    this.notice = null;
    this.actionError = null;
    this.search = InputState.new({ placeholder: "Beceri veya MCP sunucusu ara..." });
    this.search.on("change", (_e, cx) => { this.query = this.search.value(); cx.notify(); });
    this.data = shared(CACHE_KEY) ?? null;
    this.refresh(cx);
    cx.timer.every(REFRESH_MS, (cx) => this.refresh(cx));
  }

  refresh(cx) {
    if (this.loading) return;
    this.loading = true;
    this.error = null;
    cx.notify();
    const script = `${appHome().replace(/\\/g, "/")}/mods/sero-mcpskill/scan.py`;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("python3", [script], { timeout: 15000 }).catch(() => null);
        if (r && r.code === 0 && r.stdout.trim()) {
          const parsed = JSON.parse(r.stdout.trim());
          this.data = parsed;
          setShared(CACHE_KEY, parsed);
        } else {
          this.error = (r?.stderr || "Beceriler okunamadı").trim().slice(0, 120);
        }
      } catch (e) {
        this.error = String(e?.message ?? e).slice(0, 120);
      } finally {
        this.loading = false;
        cx.notify();
      }
    });
  }

  act(cx, kind, action, name) {
    if (this.acting) return;
    this.acting = name;
    this.notice = null;
    this.actionError = null;
    cx.notify();
    const script = `${appHome().replace(/\\/g, "/")}/mods/sero-mcpskill/act.py`;
    cx.spawn(async (cx) => {
      let ok = false;
      let msg = "";
      try {
        const r = await exec("python3", [script, kind, action, name], { timeout: 30000 }).catch(() => null);
        try {
          const res = JSON.parse((r?.stdout ?? "").trim() || "null");
          ok = Boolean(res?.ok);
          msg = res?.mesaj ?? "";
        } catch { ok = false; }
        if (!ok && !msg) msg = (r?.stderr || "İşlem başarısız").trim().slice(0, 160);
      } catch (e) {
        msg = String(e?.message ?? e).slice(0, 160);
      }
      this.acting = null;
      this.confirm = null;
      if (ok) this.notice = `${name} ${action === "off" ? "kapatıldı" : "açıldı"} · yeni oturumda geçerli`;
      else this.actionError = msg || "İşlem başarısız";
      cx.notify();
      this.refresh(cx);
    });
  }

  miniBtn(t, id, label, fn) {
    return div().id(id).h(20).px(6).flex().items_center().rounded(4).flex_none().cursor_pointer().bg(t.raised).text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); fn(cx); })
      .child(label);
  }

  toggleBtn(t, kind, item, cx) {
    const id = `toggle-${kind}-${item.name}`;
    if (this.confirm?.kind === kind && this.confirm?.name === item.name) {
      return h_flex().flex_none().gap(4).items_center()
        .child(div().text_size(10).text_color(t.muted).child("Kapatılsın mı?"))
        .child(this.miniBtn(t, `${id}-yes`, "Evet", (c2) => this.act(c2, kind, "off", item.name)))
        .child(this.miniBtn(t, `${id}-no`, "Vazgeç", (c2) => { this.confirm = null; c2.notify(); }));
    }
    const busy = this.acting === item.name;
    return this.miniBtn(t, id, busy ? "…" : item.active ? "Kapat" : "Aç", (c2) => {
      if (busy) return;
      if (item.active && kind === "mcp") { this.confirm = { kind, name: item.name }; c2.notify(); return; }
      this.act(c2, kind, item.active ? "off" : "on", item.name);
    });
  }

  matches(item) {
    const q = this.query.trim().toLowerCase();
    if (!q) return true;
    return [item.name, item.description, item.command, item.url, item.type].join(" ").toLowerCase().includes(q);
  }

  row(t, id, kind, item, sub, badge, cx) {
    const on = item.symlink ? "bağlantı→agents" : "kullanıcı";
    return v_flex().id(`row-${id}`).rounded(6).bg(t.surface).border(1).border_color(t.border).px(10).py(8).gap(4).flex_none()
      .child(h_flex().items_center().gap(6)
        .child(div().size(7).flex_none().rounded_full().bg(item.active ? (t.done ?? t.ansi2 ?? "#98c379") : t.dim))
        .child(div().flex_1().min_w(0).truncate().text_size(12).font_semibold().text_color(t.foreground).child(item.name))
        .child(div().flex_none().px(5).py(1).rounded(4).bg(t.raised).text_size(9.5).text_color(t.dim).child(badge ?? on))
        .child(div().flex_none().text_size(10).text_color(t.dim).child(item.active ? "aktif" : "pasif"))
        .child(this.toggleBtn(t, kind, item, cx)))
      .child(div().text_size(11).text_color(t.muted).child(sub || "—"));
  }

  render(cx) {
    const t = theme();
    const stop = (_e, cx) => cx.stop_propagation();
    const skills = this.data?.skills ?? [];
    const mcp = this.data?.mcp ?? [];
    const passiveSkills = skills.filter((s) => !s.active).length;
    const rows = (this.tab === "skills" ? skills : mcp).filter((x) => (this.filter === "all" || (this.filter === "active" ? x.active : !x.active)) && this.matches(x));

    const tabBtn = (id, label) => {
      const active = this.tab === id;
      return h_flex().id(`tab-${id}`).h(22).px(7).items_center().rounded(4).text_size(11.5).cursor_pointer()
        .bg(active ? t.selected : t.chrome).text_color(active ? t.foreground : t.dim)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => { this.tab = id; cx.notify(); })
        .child(label);
    };
    const chip = (id, label) => {
      const active = this.filter === id;
      return h_flex().id(`filter-${id}`).h(20).px(7).items_center().rounded(4).text_size(10.5).cursor_pointer()
        .bg(active ? t.selected : t.chrome).text_color(active ? t.foreground : t.dim)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => { this.filter = id; cx.notify(); })
        .child(label);
    };

    return v_flex().size_full().rounded(10).overflow_hidden().bg(t.chrome).border(1).border_color(t.border).text_color(t.foreground)
      .on_size_change((size, cx) => { if (Math.abs(size.width - this.width) > 8) { this.width = size.width; cx.notify(); } })
      .child(h_flex().h(36).px(10).items_center().justify_between().border_b(1).border_color(t.border).flex_none()
        .child(h_flex().gap(5).items_center()
          .child(svg(MCP_ICON).size(14).flex_none().text_color(t.foreground))
          .child(tabBtn("skills", "Beceriler"))
          .child(tabBtn("mcp", "MCP")))
        .child(h_flex().gap(6).items_center()
          .child(div().font_family(MONO).text_size(10).text_color(t.dim).child(
            this.tab === "skills" ? `${skills.length} beceri · ${passiveSkills} pasif` : `${mcp.filter((m) => m.active).length} MCP`))
          .child(h_flex().id("refresh-skills").h(22).px(7).items_center().rounded(4).text_size(11)
            .bg(t.raised).text_color(this.loading ? t.dim : t.muted)
            .hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
            .on_mouse_down("left", stop)
            .on_click((_e, cx) => this.refresh(cx))
            .child(this.loading ? "…" : "Yenile"))))
      .child(v_flex().px(10).pt(8).pb(6).gap(6).flex_none()
        .child(div().w_full().h(26).px(8).flex().items_center().rounded(4).bg(t.raised).border(1).border_color(t.border)
          .child(Input.new(this.search).h_full().w_full().text_size(11.5).font_family(MONO).text_color(t.foreground)))
        .child(h_flex().gap(4).items_center().children(FILTERS.map(([id, label]) => chip(id, label)))))
      .child(v_flex().id("skills-scroll").w_full().flex_1().min_h(0).overflow_y_scrollbar().mode("always").px(10).pb(8).gap(6)
        .when(Boolean(this.notice), (el) => el.child(div().px(2).text_size(10.5).text_color(t.done ?? t.ansi2 ?? "#98c379").child(this.notice)))
        .when(Boolean(this.actionError), (el) => el.child(div().px(2).text_size(10.5).text_color(t.blocked ?? t.ansi1).child(this.actionError)))
        .when(Boolean(this.error), (el) => el.child(div().p(10).rounded(6).bg(t.surface).border(1).border_color(t.blocked ?? t.ansi1).text_size(11.5).text_color(t.blocked ?? t.ansi1).child(this.error)))
        .when(rows.length === 0 && !this.loading, (el) => el.child(div().p(12).text_size(12).text_color(t.dim).child("Eşleşen kayıt yok.")))
        .children(rows.map((item, i) => this.row(
          t,
          `${this.tab}-${i}`,
          this.tab === "skills" ? "skill" : "mcp",
          item,
          this.tab === "skills" ? item.description : [item.type, item.command || item.url].filter(Boolean).join(" · "),
          this.tab === "mcp" ? "mcp" : null,
          cx)))
        .child(div().pt(6).text_size(10).text_color(t.dim).child("Değişiklik yeni oturumlarda geçerli olur.")));
  }
}
