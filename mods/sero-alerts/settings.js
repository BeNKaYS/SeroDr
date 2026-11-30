// mod.json içindeki `settings` bloğunu varsayılanların üzerine güvenli biçimde birleştirir.
import { readTextFile, appHome } from "herdr";

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function mergeSettings(defaults, given, problems = [], path = "") {
  const result = { ...defaults };
  if (!isObject(given)) {
    if (given !== undefined) problems.push(`${path || "settings"} nesne olmalı`);
    return result;
  }
  for (const [key, value] of Object.entries(given)) {
    const name = path ? `${path}.${key}` : key;
    if (!(key in defaults)) {
      problems.push(`${name} geçerli bir ayar değil`);
      continue;
    }
    const current = defaults[key];
    if (isObject(current)) result[key] = mergeSettings(current, value, problems, name);
    else if (typeof value === typeof current || (typeof current === "string" && typeof value === "number"))
      result[key] = value;
    else problems.push(`${name} için ${typeof current} bekleniyor`);
  }
  return result;
}

export async function loadSettings(name, defaults) {
  const problems = [];
  let given = {};
  try {
    const raw = await readTextFile(`${appHome()}/mods/${name}/mod.json`);
    given = JSON.parse(raw ?? "{}").settings ?? {};
  } catch (e) {
    problems.push(`mod.json okunamadı: ${e.message}`);
  }
  return { settings: mergeSettings(defaults, given, problems), problems };
}
