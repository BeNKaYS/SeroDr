// SeroBetterSetting → Sero Browser alanından düzenlenen çalışma ayarları.
import { appHome, readTextFile } from "herdr";
export const SETTINGS = {
  machines: null,
  scanEveryMs: 4000,
  cardFps: 1,
  viewerFps: 15,
  // Özel SSH hedefleri gerekirse buradan belirtilebilir:
  // "makine": { args: ["-p", "2222"], target: "kullanici@sunucu" }
  ssh: {},
  sshBinary: "ssh",
};
const bounded = (value, low, high, fallback) => typeof value === "number" && Number.isFinite(value)
  ? Math.max(low, Math.min(high, Math.round(value))) : fallback;
export async function loadSettings() {
  try {
    const text = await readTextFile(`${appHome()}/mods/sero-browser/mod.json`);
    const given = JSON.parse(text ?? "{}").settings ?? {};
    SETTINGS.machines = given.scope === "local" ? [null] : null;
    SETTINGS.scanEveryMs = bounded(given.scanEveryMs, 1000, 60000, 4000);
    SETTINGS.cardFps = bounded(given.cardFps, 1, 5, 1);
    SETTINGS.viewerFps = bounded(given.viewerFps, 1, 30, 15);
  } catch (error) {
    console.warn(`Sero Browser ayarları okunamadı; varsayılanlar kullanılıyor: ${error.message ?? error}`);
  }
}
