// Sero Bildirimler metin biçimlendirme: ajan durumundan ve terminal ekranından bildirim metni üretir.
export const WORDS = { blocked: "ONAY BEKLİYOR", done: "BİTTİ" };
export const MESSAGE_MAX = 140;

const ANSI = /\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g;
const EDGES = /^[\s│┃║|╭╰>❯●○◆⏺•*\-]+|[\s│┃║|╮╯]+$/g;
const CHROME = /^\s*(?:[❯›>$]|[⏵✻※⎿]|\[hc\]|[─━═╌┄\-_\s]*$)|shift\+tab|esc to |turn off (?:with|recaps)|\? for shortcuts|ctrl\+[a-z] to/i;
const PROMPT = /^\s*[❯›]\s/;
const REPLY = /^\s*[⏺•●]\s+(?![\w.-]+\()/;

export function agentName(agent) {
  return agent.program?.name || agent.app || agent.title || agent.address;
}

export function title(agent) {
  const space = (agent.space_name ?? "").trim();
  const who = space ? `${agentName(agent)} / ${space}` : agentName(agent);
  return `${who} - ${WORDS[agent.status]}`;
}

export function tab(agent) {
  const name = (agent.tab_name ?? "").trim();
  if (!name || name === (agent.space_name ?? "").trim() || /^\d+$/.test(name)) return "";
  return name;
}

function lines(screen) {
  return (screen ?? "").replace(ANSI, "").split("\n");
}

function clean(line) {
  return line.replace(EDGES, "").replace(/\s+/g, " ").trim();
}

function cut(text, max = MESSAGE_MAX) {
  if (text.length <= max) return text;
  const room = text.slice(0, max - 1);
  const word = room.lastIndexOf(" ");
  return `${(word > max / 2 ? room.slice(0, word) : room).replace(/[\s,;:.]+$/, "")}…`;
}

export function question(screen) {
  const all = lines(screen);
  for (let i = all.length - 1; i >= 0; i--) {
    const line = clean(all[i]);
    if (line.length > 3 && line.endsWith("?")) return cut(line);
  }
  return null;
}

export function result(screen) {
  const all = lines(screen);
  let end = all.length - 1;
  while (end >= 0 && (CHROME.test(all[end]) || !/\p{L}/u.test(all[end]))) end--;
  if (end < 0) return null;
  let start = end;
  while (start > 0 && all[start - 1].trim() && !PROMPT.test(all[start - 1])) start--;
  for (let i = end; i >= 0 && !PROMPT.test(all[i]); i--) {
    if (REPLY.test(all[i])) { start = i; break; }
  }
  const text = all.slice(start, end + 1).map(clean).filter(Boolean).join(" ");
  return text ? cut(text) : null;
}

export function message(agent, screen) {
  return agent.status === "blocked" ? question(screen) : result(screen);
}

export function escapeMarkup(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function alert(agent, screen) {
  const where = tab(agent);
  const said = message(agent, screen);
  return {
    title: title(agent),
    tab: where,
    message: said ?? "",
    body: [where, said].filter(Boolean).join(" · "),
  };
}
