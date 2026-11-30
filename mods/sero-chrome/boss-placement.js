import { appHome, readTextFile, watchFolder, layout, run, shared, setShared, checking } from "herdr";

const find = (node, id) => node?.id === id ? node : (node?.children ?? []).map((n) => find(n, id)).find(Boolean);
const VALID_PLACEMENTS = new Set(["popup", "sidebar", "right-bottom"]);
const normalize = (s) => ({
  ...s,
  placement: VALID_PLACEMENTS.has(s?.placement) ? s.placement : "popup",
  panelHeight: Number.isFinite(s?.panelHeight) ? Math.max(240, Math.min(500, Math.round(s.panelHeight))) : 300,
});

export function watchBossPlacement(cx) {
  const state = { closed: false, watch: null };
  if (checking()) return state;
  cx.spawn(async (cx) => {
    while (!state.closed) {
      // Önce izleyiciyi kur: okuma sırasında gelen değişiklik kaybolmasın.
      state.watch = watchFolder(`${appHome()}/mods/sero-boss`);
      try {
        const raw = await readTextFile(`${appHome()}/mods/sero-boss/mod.json`);
        const config = normalize(JSON.parse(raw).settings);
        if (state.closed) break;
        if (JSON.stringify(shared("sero-boss.config")) !== JSON.stringify(config)) setShared("sero-boss.config", config);
        const tree = layout();
        const leftBlock = find(tree, "sero-boss-panel");
        const rightBlock = find(tree, "sero-boss-right-panel");
        const rightPanel = find(tree, "panel");
        const showLeft = config.placement === "sidebar";
        const showRight = config.placement === "right-bottom";
        if (leftBlock) {
          if (Boolean(leftBlock.hidden) === showLeft) run(showLeft ? "layout.show" : "layout.hide", { id: leftBlock.id });
          if (showLeft && leftBlock.size?.px !== config.panelHeight) run("layout.resize", { id: leftBlock.id, px: config.panelHeight });
        }
        if (rightBlock) {
          if (showRight && rightPanel?.hidden) run("layout.show", { id: rightPanel.id });
          if (Boolean(rightBlock.hidden) === showRight) run(showRight ? "layout.show" : "layout.hide", { id: rightBlock.id });
          if (showRight && rightBlock.size?.px !== config.panelHeight) run("layout.resize", { id: rightBlock.id, px: config.panelHeight });
        }
      } catch (e) {
        if (!state.closed) console.warn(`Sero Boss yerleşimi okunamadı: ${e.message ?? e}`);
      }
      try { await state.watch; } catch { break; }
    }
    state.watch?.cancel();
  });
  return state;
}
export function stopBossPlacement(state) { if (state) { state.closed = true; state.watch?.cancel(); } }
