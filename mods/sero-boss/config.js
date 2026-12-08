import { appHome, readTextFile, writeTextFile, shared, setShared, notify } from "herdr";
export const bossConfig = () => shared("sero-boss.config") ?? { placement: "popup", panelHeight: 300 };
export async function saveBossConfig(change) {
  try {
    const path = `${appHome()}/mods/sero-boss/mod.json`;
    const raw = await readTextFile(path), manifest = JSON.parse(raw);
    manifest.settings = { ...manifest.settings, ...change };
    await writeTextFile(path, JSON.stringify(manifest, null, 2) + "\n", raw);
    setShared("sero-boss.config", { ...bossConfig(), ...change });
  } catch (e) { notify({ title: "Sero Boss", body: `Yerleşim kaydedilemedi: ${e.message ?? e}`, level: "error" }); }
}
