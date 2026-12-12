// Karala-Sero: AI cevaplarını derleyip düzenlemek ve tekrar AI'ya vermek için kalıcı karalama defteri.
import * as fs from "fs/promises";
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea, TextView } from "gpui-base";
import {
  appHome,
  checking,
  closeOverlay,
  focused,
  agents,
  panes,
  terminals,
  notify,
  props,
  readTextFile,
  run,
  shared,
  setShared,
  theme,
} from "herdr";

const STORAGE_KEY = "karala-sero.draft";
const SHARED_OPEN_KEY = "karala-sero.openOverlay";
const SHARED_HAS_TEXT_KEY = "karala-sero.hasText";
const ICONS = "mods/karala-sero";

const PLACEHOLDER =
  "AI cevaplarını buraya yapıştır, derle ve düzenle…\n\nPencereyi kapatsan bile \"Defteri Temizle\" diyene kadar notların burada saklanır.";

const dataDir = () => `${appHome()}/data/karala-sero`;
const dataFile = () => `${dataDir()}/notlar.md`;

const icon = (name) => svg(`${ICONS}/${name}.svg`);

function loadDraftSync() {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return typeof val === "string" ? val : "";
  } catch {
    return "";
  }
}

function saveDraftSync(text) {
  const safe = typeof text === "string" ? text : "";
  try {
    localStorage.setItem(STORAGE_KEY, safe);
  } catch {}
  if (!checking()) {
    try {
      setShared(SHARED_HAS_TEXT_KEY, safe.trim().length > 0);
    } catch {}
  }
}

async function writeDiskFile(text) {
  if (checking()) return;
  try {
    await fs.mkdir(dataDir(), { recursive: true });
    await fs.writeFile(dataFile(), typeof text === "string" ? text : "");
  } catch {}
}

function activeTarget() {
  const f = focused();
  const ags = agents() ?? [];
  const ps = panes() ?? [];
  const ts = terminals() ?? [];

  const ag =
    (f?.agent ? ags.find((a) => a.address === f.agent) : null) ??
    (f?.terminal ? ags.find((a) => a.address === f.terminal) : null) ??
    (f?.pane ? ags.find((a) => a.pane === f.pane) : null) ??
    ags.find((a) => a.focused) ??
    null;

  if (ag) {
    return {
      address: ag.address,
      pane: ag.pane,
      label: ag.program?.name || ag.app || ag.pane_name || "AI Sohbeti",
    };
  }

  const pane =
    (f?.pane ? ps.find((p) => p.pane === f.pane && p.terminal) : null) ??
    (f?.tab ? ps.find((p) => p.tab === f.tab && p.terminal) : null) ??
    ps.find((p) => p.focused && p.terminal) ??
    null;

  if (pane?.terminal) {
    return {
      address: pane.terminal,
      pane: pane.pane,
      label: pane.program?.name || pane.name || pane.title || "Aktif Terminal",
    };
  }

  if (f?.terminal) {
    const term = ts.find((t) => t.address === f.terminal);
    return {
      address: f.terminal,
      pane: null,
      label: term?.program?.name || "Aktif Terminal",
    };
  }

  return null;
}

function statsText(text) {
  if (!text || !text.length) return "Boş";
  const lines = text.split(/\r?\n/).length;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return `${lines} satır · ${words} kelime · ${text.length} krk`;
}

function control(el, onClick) {
  return el
    .cursor_pointer()
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      cx.stop_propagation();
      onClick(cx);
    });
}

export default class KaralaSero extends View {
  init(p, cx) {
    this.closed = false;
    this.overlayId = p?.overlay ?? props()?.overlay ?? null;
    this.handle = cx.focus_handle();

    if (!checking() && this.overlayId) {
      setShared(SHARED_OPEN_KEY, this.overlayId);
    }

    const initial = loadDraftSync();
    this.text = initial;
    this.dirty = false;
    this.preview = false;
    this.confirmClear = false;
    this.areaHeight = 360;
    this.statusMsg = null;
    this.saveSeq = 0;
    this.statusSeq = 0;
    this.clearSeq = 0;

    this.area = TextareaState.new({
      value: initial,
      placeholder: PLACEHOLDER,
    });
    this.area.set_soft_wrap(true);

    this.area.on("change", (_e, cx) => {
      const val = this.area ? this.area.value() : "";
      this.dirty = true;
      this.text = val;
      if (this.confirmClear && val.length > 0) this.confirmClear = false;
      saveDraftSync(val);
      this.scheduleDiskSave(val, cx);
      cx.notify();
    });

    this.area.on("blur", (_e, cx) => {
      const val = this.currentText();
      this.text = val;
      saveDraftSync(val);
      this.scheduleDiskSave(val, cx);
    });

    if (!checking()) {
      setShared(SHARED_HAS_TEXT_KEY, initial.trim().length > 0);
      this.area.focus();
    }

    // localStorage boşsa diskteki yedekten geri yükle (kullanıcı henüz yazmadıysa)
    if (!initial && !checking()) {
      cx.spawn(async (cx) => {
        try {
          const disk = await readTextFile(dataFile());
          if (!this.closed && !this.dirty && disk && disk.length > 0 && this.area) {
            this.text = disk;
            this.area.set_value(disk);
            saveDraftSync(disk);
            cx.notify();
          }
        } catch {}
      });
    }
  }

  currentText() {
    if (this.area) {
      try {
        return this.area.value();
      } catch {}
    }
    return this.text ?? "";
  }

  scheduleDiskSave(val, cx) {
    if (checking()) return;
    const seq = ++this.saveSeq;
    cx.spawn(async (cx) => {
      await cx.sleep(350);
      if (seq !== this.saveSeq || this.closed) return;
      await writeDiskFile(val);
    });
  }

  flashStatus(kind, text, cx, ms = 2200) {
    const seq = ++this.statusSeq;
    this.statusMsg = { kind, text };
    cx.notify();
    cx.spawn(async (cx) => {
      await cx.sleep(ms);
      if (seq !== this.statusSeq || this.closed) return;
      this.statusMsg = null;
      cx.notify();
    });
  }

  applyText(next, cx) {
    this.dirty = true;
    this.text = next;
    if (this.area) {
      this.area.set_value(next);
    }
    saveDraftSync(next);
    this.scheduleDiskSave(next, cx);
    cx.notify();
  }

  appendFromClipboard(cx) {
    const clip = safeClip(cx);
    if (!clip || !clip.trim()) {
      this.flashStatus("warn", "Panoda eklenecek metin bulunamadı.", cx);
      return;
    }
    const cur = this.currentText();
    let next;
    if (!cur.trim()) {
      next = clip;
    } else {
      const sep = cur.endsWith("\n\n") ? "" : cur.endsWith("\n") ? "\n" : "\n\n";
      next = `${cur}${sep}${clip}`;
    }
    this.preview = false;
    this.confirmClear = false;
    this.applyText(next, cx);
    if (this.area) this.area.focus();
    this.flashStatus("ok", "Panodan deftere eklendi.", cx);
  }

  insertSeparator(cx) {
    const cur = this.currentText();
    if (!this.preview && this.area) {
      const sep = !cur.trim() ? "---\n" : "\n\n---\n\n";
      this.area.replace(sep);
      const val = this.area.value();
      this.dirty = true;
      this.text = val;
      saveDraftSync(val);
      this.scheduleDiskSave(val, cx);
      this.area.focus();
      cx.notify();
      return;
    }
    const sep = !cur.trim() ? "---\n" : cur.endsWith("\n\n") ? "---\n\n" : cur.endsWith("\n") ? "\n---\n\n" : "\n\n---\n\n";
    this.preview = false;
    this.applyText(`${cur}${sep}`, cx);
    if (this.area) this.area.focus();
  }

  copyAll(cx) {
    const val = this.currentText();
    if (!val.trim()) {
      this.flashStatus("warn", "Defter boş, kopyalanacak metin yok.", cx);
      return;
    }
    cx.write_to_clipboard(val);
    this.flashStatus("ok", "Tüm defter panoya kopyalandı ✓", cx);
  }

  sendToAI(cx) {
    const val = this.currentText();
    if (!val.trim()) {
      this.flashStatus("warn", "Defter boş, gönderilecek metin yok.", cx);
      return;
    }
    this.text = val;
    saveDraftSync(val);
    this.scheduleDiskSave(val, cx);
    cx.write_to_clipboard(val);

    const target = activeTarget();
    if (!target?.address) {
      this.flashStatus("warn", "Aktif terminal yok — metin panoya kopyalandı.", cx, 3000);
      notify({
        title: "Karala-Sero",
        body: "Aktif bir AI terminali bulunamadı; derlediğin notlar panoya kopyalandı.",
        level: "warning",
        timeout: 3000,
      });
      return;
    }

    if (this.overlayId) {
      if (!checking() && shared(SHARED_OPEN_KEY) === this.overlayId) {
        setShared(SHARED_OPEN_KEY, null);
      }
      closeOverlay(this.overlayId);
    }
    if (target.pane) run("pane.focus", { pane: target.pane });
    else run("pane.focus", { terminal: target.address });
    run("terminal.paste");

    notify({
      title: "Karala-Sero",
      body: `${target.label} sohbetine yapıştırıldı (notların defterde korunuyor).`,
      level: "success",
      timeout: 2500,
    });
  }

  requestClear(cx) {
    if (!this.currentText().length) return;
    const seq = ++this.clearSeq;
    this.confirmClear = true;
    cx.notify();
    cx.spawn(async (cx) => {
      await cx.sleep(5000);
      if (seq !== this.clearSeq || this.closed) return;
      if (this.confirmClear) {
        this.confirmClear = false;
        cx.notify();
      }
    });
  }

  cancelClear(cx) {
    this.confirmClear = false;
    cx.notify();
  }

  confirmClearNow(cx) {
    this.confirmClear = false;
    this.preview = false;
    this.applyText("", cx);
    if (!checking()) {
      cx.spawn(async () => {
        await writeDiskFile("");
      });
    }
    if (this.area) this.area.focus();
    this.flashStatus("ok", "Defter temizlendi.", cx);
  }

  closeWindow() {
    const val = this.currentText();
    this.text = val;
    saveDraftSync(val);
    if (this.overlayId) {
      if (!checking() && shared(SHARED_OPEN_KEY) === this.overlayId) {
        setShared(SHARED_OPEN_KEY, null);
      }
      closeOverlay(this.overlayId);
    }
  }

  async close() {
    this.closed = true;
    let finalText = this.text ?? "";
    if (this.area) {
      try {
        finalText = this.area.value();
      } catch {}
      try {
        this.area.release();
      } catch {}
      this.area = null;
    }
    this.text = finalText;
    if (!checking()) {
      saveDraftSync(finalText);
      if (this.overlayId && shared(SHARED_OPEN_KEY) === this.overlayId) {
        setShared(SHARED_OPEN_KEY, null);
      }
      await writeDiskFile(finalText);
    }
  }

  toolBtn(t, id, label, iconName, tip, onClick, opts = {}) {
    const { active = false, solid = false, danger = false, disabled = false } = opts;
    const bg = disabled
      ? t.canvas
      : danger
        ? t.blocked
        : solid
          ? t.solid
          : active
            ? t.selected
            : t.raised;
    const fg = disabled
      ? t.dim
      : danger
        ? "#ffffff"
        : solid
          ? t.solid_foreground
          : active
            ? t.foreground
            : t.foreground;

    const btn = h_flex()
      .id(id)
      .h(26)
      .px(9)
      .gap(5)
      .flex_none()
      .items_center()
      .rounded(6)
      .border_1()
      .border_color(danger ? t.blocked : solid ? t.solid : active ? t.accent : t.border)
      .bg(bg)
      .text_color(fg)
      .text_size(11.5)
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .when(Boolean(iconName), (el) => el.child(icon(iconName).size(13).flex_none()))
      .child(label);

    if (disabled) {
      return btn.opacity(0.55).on_mouse_down("left", (_e, cx) => cx.stop_propagation());
    }

    return control(
      btn.hover((s) => (danger || solid ? s.opacity(0.9) : s.bg(t.hover))),
      onClick,
    );
  }

  render() {
    const t = theme();
    const val = this.currentText();
    const hasText = val.trim().length > 0;
    const target = activeTarget();
    const sendTip = target
      ? `Notları ${target.label} sohbetine Enter göndermeden yapıştır (defterdeki notların silinmez)`
      : "Aktif AI terminali bulunursa yapıştırır, yoksa panoya kopyalar";

    return v_flex()
      .id("karala-sero")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          if (this.confirmClear) {
            this.cancelClear(cx);
          } else {
            this.closeWindow();
          }
        }
      })
      .size_full()
      .min_h(0)
      .bg(t.surface)
      .text_color(t.foreground)
      .rounded(10)
      .overflow_hidden()
      .border(1)
      .border_color(t.border)
      // Üst başlık çubuğu (sürüklenebilir alan)
      .child(
        h_flex()
          .h(42)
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
              .child(icon("icon").size(16).flex_none().text_color(t.accent))
              .child(div().font_semibold().text_size(13.5).child("Karala-Sero"))
              .child(
                div()
                  .px(7)
                  .py(2)
                  .rounded(5)
                  .bg(t.canvas)
                  .text_size(10.5)
                  .text_color(hasText ? t.muted : t.dim)
                  .child(statsText(val)),
              ),
          )
          .child(
            h_flex()
              .gap(4)
              .items_center()
              .flex_none()
              .child(
                control(
                  h_flex()
                    .id("ks-close")
                    .size(26)
                    .items_center()
                    .justify_center()
                    .rounded(6)
                    .text_color(t.muted)
                    .hover((s) => s.bg(t.hover).text_color(t.foreground))
                    .tooltip("Kapat — içeriğin silinmez (Esc)")
                    .child(icon("x").size(15)),
                  () => this.closeWindow(),
                ),
              ),
          ),
      )
      // Hızlı derleme araç çubuğu
      .child(
        h_flex()
          .h(38)
          .px(10)
          .gap(6)
          .flex_none()
          .items_center()
          .justify_between()
          .bg(t.surface)
          .border_b(1)
          .border_color(t.border)
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .child(
                this.toolBtn(
                  t,
                  "ks-paste-append",
                  "Panodan Ekle",
                  "paste",
                  "Panodaki AI cevabını defterin sonuna ekle",
                  (cx) => this.appendFromClipboard(cx),
                ),
              )
              .child(
                this.toolBtn(
                  t,
                  "ks-sep",
                  "Ayırıcı (---)",
                  null,
                  "Bölüm ayırıcı çizgi ekle",
                  (cx) => this.insertSeparator(cx),
                ),
              ),
          )
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .child(
                this.toolBtn(
                  t,
                  "ks-mode",
                  this.preview ? "Düzenle" : "Önizle",
                  this.preview ? "pencil" : "eye",
                  this.preview ? "Yazma moduna dön" : "Markdown olarak önizle",
                  (cx) => {
                    this.preview = !this.preview;
                    if (!this.preview && this.area) this.area.focus();
                    cx.notify();
                  },
                  { active: this.preview, disabled: !hasText && !this.preview },
                ),
              ),
          ),
      )
      // Ana yazı / önizleme alanı
      .child(
        div()
          .flex_1()
          .min_h(0)
          .w_full()
          .p(10)
          .bg(t.background)
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .child(
            this.preview
              ? div()
                  .id("ks-preview")
                  .size_full()
                  .min_h(0)
                  .rounded(8)
                  .border_1()
                  .border_color(t.border)
                  .bg(t.canvas)
                  .overflow_y_scrollbar()
                  .px(14)
                  .py(12)
                  .child(TextView.markdown("ks-md", val || "_Defter boş._").selectable(true))
              : div()
                  .id("ks-editor-wrap")
                  .size_full()
                  .min_h(0)
                  .rounded(8)
                  .border_1()
                  .border_color(t.input ?? t.border)
                  .bg(t.canvas)
                  .p(8)
                  .child(
                    div()
                      .size_full()
                      .min_h(0)
                      .on_size_change((size, cx) => {
                        const h = Math.max(120, Math.floor(size.height));
                        if (Math.abs(h - this.areaHeight) > 2) {
                          this.areaHeight = h;
                          cx.notify();
                        }
                      })
                      .child(
                        Textarea.new(this.area)
                          .w_full()
                          .h(this.areaHeight)
                          .text_size(13)
                          .text_color(t.foreground),
                      ),
                  ),
          ),
      )
      // Durum şeridi (otomatik kayıt veya bildirim mesajı)
      .child(
        h_flex()
          .h(24)
          .px(12)
          .flex_none()
          .items_center()
          .justify_between()
          .bg(t.surface)
          .border_t(1)
          .border_color(t.border)
          .text_size(11)
          .child(
            div()
              .truncate()
              .text_color(
                this.statusMsg
                  ? this.statusMsg.kind === "warn"
                    ? t.blocked
                    : t.done ?? t.accent
                  : t.dim,
              )
              .child(
                this.statusMsg
                  ? this.statusMsg.text
                  : hasText
                    ? "Otomatik kaydedildi · Kapatınca silinmez"
                    : "Hazır · Yazdıkların defteri temizleyene kadar saklanır",
              ),
          )
          .when(Boolean(target), (el) =>
            el.child(
              div()
                .flex_none()
                .pl(8)
                .text_color(t.dim)
                .child(`Hedef: ${target.label}`),
            ),
          ),
      )
      // Alt işlem çubuğu (Defteri Temizle | Kopyala | AI'ya Yapıştır)
      .child(
        h_flex()
          .h(44)
          .px(10)
          .gap(8)
          .flex_none()
          .items_center()
          .justify_between()
          .bg(t.chrome)
          .border_t(1)
          .border_color(t.border)
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .when(!this.confirmClear, (el) =>
                el.child(
                  this.toolBtn(
                    t,
                    "ks-clear",
                    "Defteri Temizle",
                    "trash",
                    "Defterdeki tüm notları kalıcı olarak sil",
                    (cx) => this.requestClear(cx),
                    { disabled: !hasText },
                  ),
                ),
              )
              .when(this.confirmClear, (el) =>
                el
                  .child(
                    this.toolBtn(
                      t,
                      "ks-clear-confirm",
                      "Emin misin? Temizle",
                      "trash",
                      "Onayla ve defteri tamamen boşalt",
                      (cx) => this.confirmClearNow(cx),
                      { danger: true },
                    ),
                  )
                  .child(
                    this.toolBtn(
                      t,
                      "ks-clear-cancel",
                      "Vazgeç",
                      null,
                      "Temizlemeyi iptal et",
                      (cx) => this.cancelClear(cx),
                    ),
                  ),
              ),
          )
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .child(
                this.toolBtn(
                  t,
                  "ks-copy",
                  "Kopyala",
                  "copy",
                  "Tüm defteri panoya kopyala",
                  (cx) => this.copyAll(cx),
                  { disabled: !hasText },
                ),
              )
              .child(
                this.toolBtn(
                  t,
                  "ks-send-ai",
                  "AI'ya Yapıştır",
                  "send",
                  sendTip,
                  (cx) => this.sendToAI(cx),
                  { solid: true, disabled: !hasText },
                ),
              ),
          ),
      );
  }
}

// Pano okuma izni olmayan ortamlarda (herdr-app check) hata yerine undefined döner.
function safeClip(cx) {
  try { return cx.read_from_clipboard(); } catch { return undefined; }
}
