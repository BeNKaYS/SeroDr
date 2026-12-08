// The Options dialog: this mod opened as an overlay with props { options: true }.
// `herdr-app do sero-boss.options`, or OPTS in the panel header. Choices are saved in shared
// state ("sero-boss.options"), which every copy of the mod reads, so the panel follows at once.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { shared, setShared, openOverlay, closeOverlay, props } from "herdr";
import { ink, txt, PETS } from "./art.js";
import { bossConfig, saveBossConfig } from "./config.js";
import { FLOORS, HEIGHTS, readOptions } from "./rules.js";

export const OPTIONS_KEY = "sero-boss.options";
export const options = () => readOptions(bossConfig());
export function setOption(change) { return saveBossConfig(change); }
export const openOptions = () => openOverlay({ mod: "sero-boss", kind: "dialog", width: 440, height: 0.86, props: { options: true } });

const PANEL = "#2b2f3a", LABEL = "#9aa3b0", TEXT = "#fff8e1";

// A pill that's yellow when chosen.
function pill(id, label, on, onClick, swatch) {
  return h_flex().id(`opt-${id}`).h(22).px(6).gap(5).items_center().bg(on ? "#ffd86a" : "#4a5263").cursor_pointer()
    .on_click((_e, cx) => { onClick(cx); cx.notify(); })
    .when(!!swatch, (e) => e.child(div().size(10).bg(swatch).border(1).border_color(ink)))
    .child(txt(label, 10, on ? ink : TEXT));
}
const section = (title, note, items) => v_flex().gap(5)
  .child(txt(title, 12, TEXT))
  .when(!!note, (e) => e.child(txt(note, 10, LABEL)))
  .child(h_flex().flex_wrap().gap(4).children(items));

export function optionsDialog(handle) {
  const o = options(), config = bossConfig();
  const close = () => closeOverlay(props().overlay);
  const onOff = (id, key, value) => [pill(`${id}-on`, "Açık", value, () => setOption({ [key]: true })), pill(`${id}-off`, "Kapalı", !value, () => setOption({ [key]: false }))];
  return v_flex().id("saw-options").track_focus(handle)
    .on_key_down((e, cx) => { if (e.key === "escape") { close(); cx.stop_propagation(); } })
    .size_full().overflow_y_scrollbar().p(16).gap(14).bg(PANEL)
    .child(h_flex().items_center().child(div().flex_1().child(txt("Sero Boss Ayarları", 16, TEXT))).child(txt("Esc", 10, LABEL)))
    .child(section("Yerleşim", "Sol alt veya sağ alt panel isteğe bağlıdır. Robot simgesi pencereyi açar.",
      [pill("popup", "Açılır pencere", config.placement === "popup", (cx) => cx.spawn(async () => { await saveBossConfig({ placement: "popup" }); })),
       pill("sidebar", "Sol alt panel", config.placement === "sidebar", (cx) => cx.spawn(async () => { await saveBossConfig({ placement: "sidebar" }); })),
       pill("right-bottom", "Sağ alt panel", config.placement === "right-bottom", (cx) => cx.spawn(async () => { await saveBossConfig({ placement: "right-bottom" }); }))]))
    .child(section("Panel yüksekliği", "Sol alt veya sağ alt panel etkinse uygulanır.", HEIGHTS.map((h) =>
      pill(`height-${h}`, `${h} px`, config.panelHeight === h, (cx) => cx.spawn(async () => { await saveBossConfig({ panelHeight: h }); })))))
    .child(section("Zemin", "Masa ve koltuğun arkasındaki renk.",
      Object.entries(FLOORS).map(([k, f]) => pill(`floor-${k}`, f.name, o.floor === k, () => setOption({ floor: k }), f.color))))
    .child(section("Hayvanlar", "Köşede görünecek dostlarını seç.",
      PETS.map((p) => pill(`pet-${p.name}`, p.name, o.pets[p.name], () => setOption({ pets: { ...o.pets, [p.name]: !o.pets[p.name] } })))))
    .child(section("Konuşma balonları", "Kapalıyken karakter sessizce tepki verir.", onOff("speech", "speech", o.speech)))
    .child(section("İşlem balonları", "Açıkken işlem, kapalıyken görev başlığı gösterilir.", onOff("activity", "activity", o.activity)))
    .child(section("Kaos modu", "Daha uzun konfeti ve daha hızlı tepkiler.", onOff("chaos", "chaos", o.chaos)))
    .child(section("Geliştirici görünümü", "Durum bilgilerini ve deneme düğmelerini gösterir.", onOff("dev", "dev", o.dev)))
    .child(div().flex_1())
    .child(h_flex().justify_end().child(h_flex().id("opt-done").h(26).px(14).items_center().bg("#ffd86a").cursor_pointer()
      .on_click(() => close()).child(txt("Tamam", 12, ink))));
}
