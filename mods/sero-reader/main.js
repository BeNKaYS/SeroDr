// Sero Okuyucu: Markdown ve kod dosyalarını Herdr içinde sözdizimi renklendirmesiyle okur.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextView } from "gpui-base";
import { theme, props, closeOverlay, exec, readTextFile, shared, setShared, panes, focused, notify } from "herdr";

const LANG_BY_EXT = {
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "jsx",
  ts: "typescript", tsx: "tsx", py: "python", json: "json", jsonc: "json",
  sh: "bash", zsh: "bash", bash: "bash", command: "bash",
  css: "css", scss: "scss", html: "html", htm: "html", svg: "xml", xml: "xml",
  yaml: "yaml", yml: "yaml", toml: "toml", ini: "ini",
  rs: "rust", go: "go", swift: "swift", java: "java", kt: "kotlin",
  c: "c", h: "c", cpp: "cpp", hpp: "cpp", cs: "csharp",
  sql: "sql", rb: "ruby", php: "php", lua: "lua", dockerfile: "dockerfile",
};

const MAX_PREVIEW_BYTES = 250_000;

function cleanQuery(raw) {
  let s = String(raw ?? "").trim();
  if (!s) return "";
  s = s.replace(/^file:\/\//i, "");
  s = s.replace(/^[("'\[`<]+|[)"'\]`>,.;:!?]+$/g, "");
  // Satır/sütun sonekini temizle: dosya.js:42:10 veya dosya.md#L12-L20
  s = s.replace(/#L\d+(?:-L?\d+)?$/i, "");
  s = s.replace(/:\d+(?::\d+)?$/, "");
  return s.trim();
}

function extOf(path) {
  const base = String(path || "").split("/").pop() || "";
  if (base.toLowerCase() === "dockerfile") return "dockerfile";
  const i = base.lastIndexOf(".");
  return i > 0 ? base.slice(i + 1).toLowerCase() : "";
}

function activeCwd() {
  const f = focused();
  const ps = panes() ?? [];
  const p =
    (f?.pane ? ps.find((x) => x.pane === f.pane && x.cwd) : null) ??
    (f?.tab ? ps.find((x) => x.tab === f.tab && x.cwd) : null) ??
    ps.find((x) => x.cwd) ??
    null;
  return p?.cwd || null;
}

export default class SeroReader extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.loading = false;
    this.error = null;
    this.filePath = null;
    this.content = "";
    this.matches = [];
    this.rawMode = false;
    this.copied = false;

    const req = shared("sero-reader.request");
    if (req) setShared("sero-reader.request", null);
    const initialRaw = req?.query || safeClip(cx) || "";
    const initial = cleanQuery(initialRaw);
    this.cwd = req?.cwd || activeCwd();

    this.queryInput = InputState.new({
      value: initial,
      placeholder: "Dosya adı veya tam yol yaz (ör. serogit-gitignore-lisans.md, main.js)…",
    });
    this.queryInput.on("submit", (_e, cx) => this.resolveAndOpen(this.queryInput.value(), cx));

    if (initial) {
      this.resolveAndOpen(initial, cx);
    }
  }

  close() {
    closeOverlay(props()?.overlay);
  }

  resolveAndOpen(rawQuery, cx) {
    const q = cleanQuery(rawQuery);
    if (!q) {
      this.error = "Okumak için bir dosya adı veya yol girin.";
      cx.notify();
      return;
    }
    this.loading = true;
    this.error = null;
    this.matches = [];
    cx.notify();

    cx.spawn(async (cx) => {
      try {
        const py = `
import os, sys, json
q = os.path.expanduser(sys.argv[1])
cwd = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] else ""
found = []
seen = set()
def add(p):
    rp = os.path.realpath(p)
    if rp not in seen and os.path.isfile(rp):
        seen.add(rp)
        found.append(rp)

if os.path.isabs(q) and os.path.isfile(q):
    add(q)
if cwd and not os.path.isabs(q):
    cand = os.path.join(cwd, q)
    if os.path.isfile(cand):
        add(cand)

roots = []
if cwd and os.path.isdir(cwd):
    roots.append((cwd, 5))
vault = os.path.expanduser("~/Documents/SeroBeyinn")
if os.path.isdir(vault):
    roots.append((vault, 5))
dev = os.path.expanduser("~/Desktop/Dev_Folder")
if os.path.isdir(dev):
    roots.append((dev, 3))

skip = {".git", "node_modules", ".next", "dist", "build", "__pycache__", ".venv", "venv", "target", ".worktrees"}
base = os.path.basename(q)
q_norm = q.replace("\\\\", "/").lstrip("./")

if not found:
    for root, max_depth in roots:
        root_depth = root.rstrip(os.sep).count(os.sep)
        for cur, dirs, files in os.walk(root):
            depth = cur.rstrip(os.sep).count(os.sep) - root_depth
            dirs[:] = [d for d in dirs if d not in skip and (not d.startswith(".") or d in (".claude", ".gemini"))] if depth < max_depth else []
            for f in files:
                if f == base or (q_norm in os.path.join(cur, f).replace("\\\\", "/") and f.lower() == base.lower()):
                    add(os.path.join(cur, f))
                    if len(found) >= 12:
                        break
            if len(found) >= 12:
                break
        if found:
            break

print(json.dumps(found, ensure_ascii=False))
`;
        const res = await exec("python3", ["-c", py, q, this.cwd || ""], { timeout: 10000 });
        let list = [];
        try {
          list = JSON.parse((res?.stdout || "[]").trim().split("\n").pop());
        } catch {}
        this.matches = Array.isArray(list) ? list : [];
        if (!this.matches.length) {
          this.filePath = null;
          this.content = "";
          this.error = `"${q}" bulunamadı (aktif proje, SeroBeyinn kasası ve Dev_Folder tarandı).`;
        } else {
          await this.loadFile(this.matches[0]);
        }
      } catch (e) {
        this.error = `Arama hatası: ${e?.message || e}`;
      } finally {
        this.loading = false;
        cx.notify();
      }
    });
  }

  async loadFile(path) {
    const txt = await readTextFile(path);
    if (txt === null) {
      this.filePath = path;
      this.content = "";
      this.error = `Dosya okunamadı: ${path}`;
      return;
    }
    this.filePath = path;
    this.error = null;
    this.content = txt.length > MAX_PREVIEW_BYTES ? `${txt.slice(0, MAX_PREVIEW_BYTES)}\n\n… (dosya çok büyük, ilk 250 KB gösteriliyor)` : txt;
    this.rawMode = false;
  }

  selectMatch(path, cx) {
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await this.loadFile(path);
      } catch (e) {
        this.error = `Dosya açılamadı: ${e?.message || e}`;
      } finally {
        this.loading = false;
        cx.notify();
      }
    });
  }

  renderBody(t) {
    if (this.loading) {
      return h_flex().size_full().items_center().justify_center().text_size(13).text_color(t.dim).child("Dosya aranıyor / yükleniyor…");
    }
    if (this.error) {
      return v_flex().p(20).gap(8)
        .child(div().text_size(13).font_semibold().text_color(t.blocked).child(this.error))
        .child(div().text_size(12).text_color(t.dim).child("Üst kutuya başka bir dosya adı veya tam yol yazıp Enter'a basabilirsin."));
    }
    if (!this.filePath) {
      return v_flex().p(24).gap(6)
        .child(div().text_size(14).font_semibold().text_color(t.foreground).child("Sero Okuyucu"))
        .child(div().text_size(12.5).text_color(t.dim).child("Terminalde bir dosya adını seçip sağ tık → \"Dosyayı Oku\" diyebilir ya da yukarıya dosya adını yazabilirsin."));
    }

    const ext = extOf(this.filePath);
    const isMd = ext === "md" || ext === "mdx" || ext === "markdown";
    const lang = LANG_BY_EXT[ext] || "";

    if (this.rawMode) {
      const lines = this.content.split(/\r?\n/);
      const numbered = lines.map((l, i) => `${String(i + 1).padStart(4, " ")} │ ${l}`).join("\n");
      return div().id("sr-raw-scroll").size_full().overflow_y_scrollbar().mode("always").p(14)
        .child(TextView.markdown("sr-raw", "```text\n" + numbered + "\n```"));
    }

    const md = isMd ? this.content : "```" + lang + "\n" + this.content + "\n```";
    return div().id("sr-md-scroll").size_full().overflow_y_scrollbar().mode("always").p(16)
      .child(TextView.markdown("sr-md", md));
  }

  btn(t, id, label, onClick, primary = false) {
    return div()
      .id(id)
      .px(9)
      .h(26)
      .flex_none()
      .flex()
      .items_center()
      .rounded(6)
      .cursor_pointer()
      .text_size(11.5)
      .font_medium()
      .bg(primary ? t.accent : t.raised)
      .text_color(primary ? (t.accent_foreground ?? t.background) : t.foreground)
      .border(1)
      .border_color(primary ? t.accent : t.border)
      .hover((s) => s.bg(primary ? t.accent : t.hover))
      .on_click(onClick)
      .child(label);
  }

  render() {
    const t = theme();
    const baseName = this.filePath ? this.filePath.split("/").pop() : "Sero Okuyucu";
    const ext = this.filePath ? extOf(this.filePath) : "";
    const lineCount = this.content ? this.content.split(/\r?\n/).length : 0;

    return v_flex()
      .id("sero-reader")
      .track_focus(this.handle)
      .on_key_down((e) => {
        if (e.key === "escape") this.close();
      })
      .size_full()
      .min_h(0)
      .bg(t.surface)
      .text_color(t.foreground)
      .rounded(10)
      .overflow_hidden()
      .border(1)
      .border_color(t.border)
      // Üst çubuk
      .child(
        h_flex()
          .h(44)
          .px(12)
          .gap(8)
          .flex_none()
          .items_center()
          .justify_between()
          .bg(t.chrome)
          .border_b(1)
          .border_color(t.border)
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .min_w(0)
              .flex_1()
              .child(svg("mods/workspace-chrome/file-text.svg").size(15).flex_none().text_color(t.accent))
              .child(div().font_semibold().text_size(13.5).truncate().child(baseName))
              .when(Boolean(this.filePath), (el) =>
                el.child(div().px(6).py(1).rounded(4).bg(t.canvas).text_size(10.5).text_color(t.dim).child(`${ext || "metin"} · ${lineCount} satır`)),
              ),
          )
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .flex_none()
              .when(Boolean(this.filePath), (el) =>
                el
                  .child(this.btn(t, "sr-mode", this.rawMode ? "Renkli Görünüm" : "Satır Numaralı", (_e, cx) => {
                    this.rawMode = !this.rawMode;
                    cx.notify();
                  }))
                  .child(this.btn(t, "sr-copy", this.copied ? "Kopyalandı ✓" : "Kopyala", (_e, cx) => {
                    cx.write_to_clipboard(this.content);
                    this.copied = true;
                    cx.notify();
                    cx.spawn(async (cx) => {
                      await cx.sleep(1500);
                      this.copied = false;
                      cx.notify();
                    });
                  }))
                  .child(this.btn(t, "sr-finder", "Finder", () => {
                    exec("open", ["-R", this.filePath]).catch(() => {});
                  }))
                  .child(this.btn(t, "sr-open", "Dışarıda Aç", () => {
                    exec("open", [this.filePath]).catch(() => {});
                  })),
              )
              .child(
                div()
                  .id("sr-close")
                  .size(26)
                  .flex()
                  .items_center()
                  .justify_center()
                  .rounded(6)
                  .cursor_pointer()
                  .text_color(t.dim)
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .tooltip("Kapat (Esc)")
                  .on_click(() => this.close())
                  .child("×"),
              ),
          ),
      )
      // Arama / dosya yolu çubuğu
      .child(
        h_flex()
          .px(12)
          .py(8)
          .gap(8)
          .flex_none()
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .child(
            h_flex()
              .flex_1()
              .h(28)
              .px(8)
              .items_center()
              .rounded(6)
              .bg(t.canvas)
              .border(1)
              .border_color(t.input)
              .child(div().flex_1().min_w(0).child(Input.new(this.queryInput).h(22).w_full().text_size(12).text_color(t.foreground))),
          )
          .child(this.btn(t, "sr-go", "Aç", (_e, cx) => this.resolveAndOpen(this.queryInput.value(), cx), true)),
      )
      // Çoklu eşleşme varsa seçici şerit
      .when(this.matches.length > 1, (el) =>
        el.child(
          h_flex()
            .px(12)
            .py(6)
            .gap(6)
            .flex_wrap()
            .flex_none()
            .bg(t.chrome)
            .border_b(1)
            .border_color(t.border)
            .child(div().text_size(11).text_color(t.dim).child(`${this.matches.length} eşleşme:`))
            .children(
              this.matches.map((p, i) => {
                const on = p === this.filePath;
                const short = p.split("/").slice(-2).join("/");
                return div()
                  .id(`sr-m-${i}`)
                  .px(7)
                  .py(2)
                  .rounded(5)
                  .text_size(11)
                  .cursor_pointer()
                  .bg(on ? t.selected : t.raised)
                  .text_color(on ? t.foreground : t.muted)
                  .hover((s) => s.bg(t.hover))
                  .on_click((_e, cx) => this.selectMatch(p, cx))
                  .child(short);
              }),
            ),
        ),
      )
      // Tam yol alt bilgisi
      .when(Boolean(this.filePath), (el) =>
        el.child(
          div()
            .px(14)
            .py(4)
            .flex_none()
            .bg(t.canvas)
            .border_b(1)
            .border_color(t.border)
            .text_size(11)
            .text_color(t.dim)
            .truncate()
            .child(this.filePath),
        ),
      )
      // İçerik
      .child(div().flex_1().min_h(0).w_full().child(this.renderBody(t)));
  }
}

// Pano okuma izni olmayan ortamlarda (herdr-app check) hata yerine undefined döner.
function safeClip(cx) {
  try { return cx.read_from_clipboard(); } catch { return undefined; }
}
