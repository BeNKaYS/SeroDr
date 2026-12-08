// Sero Bildirimler (sero-alerts): bir ajan onay beklediğinde veya başka ekrandayken işini bitirdiğinde
// macOS / Linux sistem bildirimi gönderir; tıklayınca doğrudan o ajana odaklanır ve Dock rozetini günceller.
import { View, div } from "gpui-kit";
import { agents, appHome, checking, exec, focused, hc, notify, setBadge, terminals, window } from "herdr";
import { loadSettings } from "./settings.js";
import { alert, escapeMarkup } from "./words.js";

const DEFAULT_SETTINGS = { alerts: { blocked: true, done: true } };
const BUSY = new Set(["working", "blocked"]);
const CHECK_MS = 500;
const SCREEN_LINES = 80;

const DETACH = `setsid -f sh -c "$1" sh "$2" "$3" "$4" >/dev/null 2>&1 </dev/null`;

const LINUX_SCRIPT = `
action=$(notify-send -a SeroDr -i herdr-app -A default=Aç -- "$1" "$2")
[ "$action" = default ] || exit 0
herdr-app do agent.focus "$3"
command -v hyprctl >/dev/null || exit 0
hyprctl dispatch 'hl.dsp.focus({ window = "class:^(herdr-app)$" })' >/dev/null 2>&1 ||
  hyprctl dispatch focuswindow 'class:^(herdr-app)$' >/dev/null 2>&1
`;

const MAC_SCRIPT = `
herdr=$(command -v herdr-app || true)
if [ -d "$1" ]; then
  open -g -n "$1" --args post "$2" "$3" "$4" "$5" "$herdr" && exit 0
fi
exec osascript -e 'on run argv' -e 'display notification (item 3 of argv) with title (item 1 of argv) subtitle (item 2 of argv) sound name "Glass"' -e 'end run' "$2" "$3" "$4"
`;

function looking(agent) {
  if (!window()?.active) return false;
  return focused()?.tab === agent.tab;
}

export default class SeroAlerts extends View {
  init(_props, cx) {
    if (checking()) return;
    this.settings = DEFAULT_SETTINGS;
    this.warned = false;
    this.platform = window()?.platform;
    if (this.platform !== "linux" && this.platform !== "macos") return;
    const current = agents();
    this.seen = new Map(current.map((a) => [a.address, a.status]));
    this.updateBadge(current, new Set(terminals().filter((t) => t?.parent).map((t) => t.address)));
    this.helper = `${appHome()}/mods/sero-alerts/bin/SeroAlerts.app`;
    cx.spawn(async (cx) => {
      const { settings, problems } = await loadSettings("sero-alerts", DEFAULT_SETTINGS);
      this.settings = settings;
      for (const problem of problems) console.warn(`sero-alerts ayar uyarısı: ${problem}`);
      cx.notify();
    });
    cx.timer.every(CHECK_MS, () => this.check());
  }

  check() {
    const current = agents();
    const subAgents = new Set(terminals().filter((t) => t?.parent).map((t) => t.address));
    this.updateBadge(current, subAgents);
    const live = new Set();
    for (const a of current) {
      live.add(a.address);
      const before = this.seen.get(a.address);
      this.seen.set(a.address, a.status);
      if (before === a.status || subAgents.has(a.address)) continue;
      if (!this.settings.alerts[a.status]) continue;
      if (a.status === "done" && (!BUSY.has(before) || looking(a))) continue;
      this.post(a);
    }
    for (const address of this.seen.keys()) if (!live.has(address)) this.seen.delete(address);
  }

  updateBadge(current, subAgents) {
    if (this.platform !== "macos") return;
    const blocked = current.filter((a) => a.status === "blocked" && !subAgents.has(a.address)).length;
    const badge = blocked ? String(blocked) : null;
    if (badge === this.badge) return;
    this.badge = badge;
    setBadge(badge);
  }

  async screen(address) {
    try {
      const read = await hc(["read", address, "--lines", String(SCREEN_LINES)]);
      return read?.code === 0 ? read.stdout : "";
    } catch {
      return "";
    }
  }

  async post(agent) {
    const said = alert(agent, await this.screen(agent.address));
    // Uygulama içi toast bildirimi (macOS izin / Odak Modu kapalı olsa bile her zaman görünür)
    try {
      notify({
        title: said.title,
        body: said.tab ? `${said.tab} — ${said.message}` : said.message,
        level: agent.status === "blocked" ? "warning" : "info",
      });
    } catch {}
    const target = JSON.stringify({ terminal: agent.address });
    const args = this.platform === "macos"
      ? ["-c", MAC_SCRIPT, "sh", this.helper, said.title, said.tab, said.message, target]
      : ["-c", DETACH, "sh", LINUX_SCRIPT, said.title, escapeMarkup(said.body), target];
    try {
      await exec("sh", args);
    } catch (error) {
      if (this.warned) return;
      this.warned = true;
      console.warn(`sero-alerts: bildirim gönderilemedi: ${error}`);
    }
  }

  render() {
    return div();
  }
}
