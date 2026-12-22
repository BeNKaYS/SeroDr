// SeroBetterSetting: Tüm bağlı modülleri, temaları ve mod ayarlarını tek pencerede yöneten Türkçe ayar merkezi.
import * as fs from "fs/promises";
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, InputState, Input, Checkbox } from "gpui-base";
import {
  appHome,
  exec,
  readTextFile,
  writeTextFile,
  theme,
  props,
  closeOverlay,
  run,
  window,
  layout,
  panes,
  settings,
  shared,
  setShared,
} from "herdr";

const I = (name) => `mods/sero-better-setting/icons/${name}.svg`;
const SELF_MOD = "sero-better-setting";
const SERODR_CORE_MODS = new Set(["sero-chrome", "sero-spaces", "sero-agents", "sero-tabs", "sero-pane", "nightfall-chrome", "nightfall-spaces", "nightfall-tabs", "nightfall-pane"]);
const HERDR_CORE_MODS = new Set([
  "confirm",
  "prompt",
  "menu",
  "new-menu",
  "toast",
  "help",
  "peek",
  "machine-add",
  "worktree",
  "pane",
  "spaces",
  "agents",
  "tabs",
  "workspace-chrome",
  "workspace-status",
]);

function protectedModReason(name) {
  if (name === SELF_MOD) return "Bu ayar penceresi — kapatılamaz ve kaldırılamaz.";
  if (SERODR_CORE_MODS.has(name)) return "SeroDr ana iskeleti — kaldırılamaz; Gizle / Göster ile geçici olarak saklanabilir.";
  if (HERDR_CORE_MODS.has(name)) return "Herdr sistem çekirdeği — kaldırılamaz; düzende bloğu varsa Gizle / Göster ile saklanabilir.";
  return null;
}

const PAGE_MODS = "*mods";
const PAGE_THEMES = "*themes";
const PAGE_BACKUPS = "*backups";

function pruneModFromTree(node, modName) {
  if (!isObj(node)) return false;
  let changed = false;
  if (node.content?.pane?.header?.content?.mod === modName) {
    delete node.content.pane.header;
    changed = true;
  }
  if (node.header === modName || node.header?.mod === modName) {
    delete node.header;
    changed = true;
  }
  if (Array.isArray(node.floating)) {
    const next = node.floating.filter((fl) => fl?.content?.mod !== modName);
    if (next.length !== node.floating.length) {
      node.floating = next;
      changed = true;
    }
  }
  if (Array.isArray(node.children)) {
    const next = [];
    for (const ch of node.children) {
      if (ch?.content?.mod === modName) {
        changed = true;
        continue;
      }
      if (pruneModFromTree(ch, modName)) changed = true;
      next.push(ch);
    }
    node.children = next;
    if (node.type === "stack" && node.active && !next.some((c) => c?.id === node.active)) {
      if (next[0]?.id) node.active = next[0].id;
      else delete node.active;
      changed = true;
    }
  }
  return changed;
}

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isSafeName = (s) => typeof s === "string" && s.length > 0 && !s.includes("/") && !s.includes("\\") && !s.includes("..");

// --- Renk / Tema yardımcıları ---------------------------------------------

function parseHexLuminance(hex) {
  if (typeof hex !== "string") return 0.1;
  const clean = hex.trim().replace(/^#/, "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.slice(0, 6);
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return 0.1;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function isLightThemeData(data) {
  const bg = data?.colors?.surface || data?.background || data?.colors?.canvas || "#1a1a1a";
  return parseHexLuminance(bg) > 0.45;
}

function prettyName(slug) {
  return String(slug || "")
    .replace(/\.json$/i, "")
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function formatKeyCombo(raw) {
  const mac = window()?.platform === "macos";
  const map = { cmd: mac ? "⌘" : "Cmd", alt: mac ? "⌥" : "Alt", shift: mac ? "⇧" : "Shift", ctrl: "Ctrl", super: "Super" };
  return String(raw || "")
    .split("-")
    .map((p) => map[p.toLowerCase()] ?? p.toUpperCase())
    .join(mac ? "" : "+");
}

// --- Şema / Ayar alanı yardımcıları ---------------------------------------

function flattenObj(obj, prefix = "", out = {}) {
  for (const [k, v] of Object.entries(isObj(obj) ? obj : {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (isObj(v) && Object.keys(v).length) flattenObj(v, key, out);
    else out[key] = v;
  }
  return out;
}

function getPath(obj, dotted) {
  return dotted.split(".").reduce((at, k) => (isObj(at) ? at[k] : undefined), obj);
}

function setPath(obj, dotted, value) {
  const keys = dotted.split(".");
  let at = obj;
  for (const k of keys.slice(0, -1)) {
    if (!isObj(at[k])) at[k] = {};
    at = at[k];
  }
  at[keys[keys.length - 1]] = value;
  return obj;
}

function deletePath(obj, dotted) {
  const keys = dotted.split(".");
  const trail = [obj];
  for (const k of keys.slice(0, -1)) {
    const next = trail[trail.length - 1][k];
    if (!isObj(next)) return obj;
    trail.push(next);
  }
  delete trail[trail.length - 1][keys[keys.length - 1]];
  for (let i = trail.length - 1; i > 0; i--) {
    if (!Object.keys(trail[i]).length) delete trail[i - 1][keys[i - 1]];
  }
  return obj;
}

function schemaLeaves(node, prefix = "", out = []) {
  for (const [k, spec] of Object.entries(isObj(node?.properties) ? node.properties : {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (!isObj(spec)) continue;
    if (spec.type === "object" || isObj(spec.properties)) schemaLeaves(spec, key, out);
    else out.push([key, spec]);
  }
  return out;
}

function guessFieldType(val) {
  if (typeof val === "boolean") return "boolean";
  if (typeof val === "number") return "number";
  if (Array.isArray(val)) return "list";
  return "text";
}

function fieldTypeOf(spec) {
  if (Array.isArray(spec.enum)) return "choice";
  const types = [spec.type].flat();
  if (types.includes("boolean")) return "boolean";
  if (types.includes("integer") || types.includes("number")) return "number";
  if (types.includes("array")) return "list";
  if (types.includes("string")) return "text";
  return guessFieldType(spec.default);
}

function buildFields(schema, modSettings) {
  const fields = schemaLeaves(schema?.properties?.settings).map(([key, spec]) => {
    const choices = Array.isArray(spec.enum)
      ? spec.enum.map((v) => ({
          value: v,
          label: isObj(spec["x-labels"]) && typeof spec["x-labels"][v] === "string" ? spec["x-labels"][v] : prettyName(String(v)),
        }))
      : null;
    return {
      key,
      title: typeof spec.title === "string" ? spec.title : prettyName(key.split(".").pop()),
      description: typeof spec.description === "string" ? spec.description : "",
      type: fieldTypeOf(spec),
      default: spec.default,
      choices,
      min: typeof spec.minimum === "number" ? spec.minimum : null,
      max: typeof spec.maximum === "number" ? spec.maximum : null,
      unit: typeof spec["x-unit"] === "string" ? spec["x-unit"] : "",
    };
  });
  const known = new Set(fields.map((f) => f.key));
  for (const [key, val] of Object.entries(flattenObj(modSettings))) {
    if (!known.has(key)) {
      fields.push({
        key,
        title: prettyName(key.split(".").pop()),
        description: "",
        type: guessFieldType(val),
        default: undefined,
        choices: null,
        min: null,
        max: null,
        unit: "",
      });
    }
  }
  return fields;
}

function showInputValue(val) {
  if (val === undefined || val === null) return "";
  if (Array.isArray(val)) return val.join(", ");
  return String(val);
}

function parseFieldInput(field, rawText) {
  const text = String(rawText ?? "").trim();
  if (field.type === "number") {
    if (text === "") return { error: "Sayı girilmelidir." };
    const n = Number(text);
    if (!Number.isFinite(n)) return { error: "Geçerli bir sayı girin." };
    if (field.min !== null && n < field.min) return { error: `En az ${field.min} olmalıdır.` };
    if (field.max !== null && n > field.max) return { error: `En fazla ${field.max} olmalıdır.` };
    return { value: n };
  }
  if (field.type === "list") {
    return { value: text ? text.split(",").map((s) => s.trim()).filter(Boolean) : [] };
  }
  return { value: text };
}

function removePathCmd(targetPath) {
  if (window()?.platform === "windows") {
    const q = "'" + String(targetPath).replace(/'/g, "''") + "'";
    return {
      program: "powershell.exe",
      args: ["-NoProfile", "-NoLogo", "-Command", `& { Remove-Item -LiteralPath $args[0] -Recurse -Force } ${q}`],
    };
  }
  return { program: "/bin/rm", args: ["-rf", "--", targetPath] };
}

function movePathCmd(srcPath, dstPath) {
  if (window()?.platform === "windows") {
    const q1 = "'" + String(srcPath).replace(/'/g, "''") + "'";
    const q2 = "'" + String(dstPath).replace(/'/g, "''") + "'";
    return {
      program: "powershell.exe",
      args: ["-NoProfile", "-NoLogo", "-Command", `& { Move-Item -LiteralPath $args[0] -Destination $args[1] -Force } ${q1} ${q2}`],
    };
  }
  return { program: "/bin/mv", args: ["--", srcPath, dstPath] };
}

// --- Ana Görünüm ----------------------------------------------------------

export default class SeroBetterSetting extends View {
  init(_props, cx) {
    this.section = PAGE_MODS;
    this.loading = true;
    this.busyKey = null;
    this.notice = null; // { kind: "ok" | "err", text: string }

    // Modüller
    this.mods = [];
    this.modFilter = "all"; // all | attached | custom | herdr | disabled
    this.modQuery = "";
    this.confirmRemoveMod = null;
    this.modSearch = InputState.new({ placeholder: "Modül ara (ad, açıklama, konum)…" });
    this.modSearch.on("change", (_e, cx) => {
      this.modQuery = this.modSearch.value();
      cx.notify();
    });

    // Temalar
    this.themes = [];
    this.themeFilter = "all"; // all | dark | light
    this.themeQuery = "";
    this.confirmRemoveTheme = null;
    this.activeThemeName = null;
    this.hideHerdrLayouts = true;
    this.themeSearch = InputState.new({ placeholder: "Tema ara…" });
    this.themeSearch.on("change", (_e, cx) => {
      this.themeQuery = this.themeSearch.value();
      cx.notify();
    });

    // Oturum Yedekleri
    this.backups = [];
    this.backupRoot = "~/.serodr-backups";
    this.backupNote = "";
    this.confirmRestoreBackup = null;
    this.confirmDeleteBackup = null;
    this.backupNoteInput = InputState.new({ placeholder: "İsteğe bağlı yedek notu (ör. sıfırlama öncesi)…" });
    this.backupNoteInput.on("change", (_e, cx) => {
      this.backupNote = this.backupNoteInput.value();
      cx.notify();
    });

    // Mod ayarları input havuzu ("mod:key" -> { state, value })
    this.settingInputs = {};
    this.settingErrors = {};

    // Sürüm
    this.versionText = "SeroDr";

    this.handle = cx.focus_handle();
    this.handle.focus();

    cx.spawn(async (cx) => {
      await this.loadAll();
      cx.notify();
    });
  }

  close() {
    closeOverlay(props()?.overlay);
  }

  setNotice(kind, text) {
    this.notice = { kind, text };
  }

  async readJson(path) {
    try {
      const raw = await readTextFile(path);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  async readModAbout(dirPath, manifest) {
    if (typeof manifest?.description === "string" && manifest.description.trim()) {
      return manifest.description.trim();
    }
    try {
      const src = await readTextFile(`${dirPath}/main.js`);
      if (src) {
        const lines = [];
        for (const line of src.split(/\r?\n/)) {
          const t = line.trim();
          if (t.startsWith("//")) {
            const clean = t.replace(/^\/\/\s?/, "").trim();
            if (clean) lines.push(clean);
          } else if (t === "" && lines.length === 0) {
            continue;
          } else {
            break;
          }
        }
        if (lines.length) return lines.slice(0, 2).join(" ");
      }
    } catch {}
    return "";
  }

  collectLayoutUsage() {
    const usage = new Map();
    const add = (mod, label) => {
      if (!mod) return;
      if (!usage.has(mod)) usage.set(mod, new Set());
      usage.get(mod).add(label);
    };
    const tree = layout();
    const walk = (node, hiddenAncestor = false) => {
      if (!isObj(node)) return;
      const hidden = hiddenAncestor || Boolean(node.hidden);
      if (node.content?.mod) add(node.content.mod, hidden ? "Gizli panel" : "Düzen bloğu");
      if (node.content?.pane?.header?.content?.mod) add(node.content.pane.header.content.mod, "Bölme başlığı");
      if (typeof node.header === "string" && node.header !== "tabs") add(node.header, "Yığın başlığı");
      else if (node.header?.mod) add(node.header.mod, "Yığın başlığı");
      for (const fl of node.floating ?? []) {
        if (fl?.content?.mod) add(fl.content.mod, "Yüzer panel");
      }
      for (const ch of node.children ?? []) {
        const inactive = node.type === "stack" && node.active && ch?.id && ch.id !== node.active;
        walk(ch, hidden || inactive);
      }
    };
    walk(tree, false);
    if (isObj(tree) && tree.terminal_menu) add(tree.terminal_menu, "Terminal menüsü");
    for (const p of panes() ?? []) {
      if (p?.mod) add(p.mod, "Açık bölme");
    }
    return usage;
  }

  collectLayoutBlocks() {
    const map = new Map();
    const push = (mod, entry) => {
      if (!mod || !entry?.id) return;
      if (!map.has(mod)) map.set(mod, []);
      map.get(mod).push(entry);
    };
    const tree = layout();
    const walk = (node, hiddenAncestors = [], parent = null, panelAncestorId = null) => {
      if (!isObj(node)) return;
      const nextPanelId = node.id === "panel" ? node.id : panelAncestorId;
      const nextHiddenAncestors = node.hidden && node.id ? [...hiddenAncestors, node.id] : hiddenAncestors;
      if (node.content?.mod && node.id) {
        const inStack = parent?.type === "stack";
        const stackActive = !inStack || !parent.active || parent.active === node.id;
        push(node.content.mod, {
          id: node.id,
          hidden: Boolean(node.hidden),
          parentHidden: hiddenAncestors.length > 0,
          ancestorHiddenIds: [...hiddenAncestors],
          inStack,
          stackId: inStack ? parent.id : null,
          stackActive,
          panelId: nextPanelId,
          floating: false,
        });
      }
      for (const fl of node.floating ?? []) {
        if (fl?.content?.mod && fl.id) {
          push(fl.content.mod, {
            id: fl.id,
            hidden: Boolean(fl.hidden),
            parentHidden: false,
            ancestorHiddenIds: [],
            inStack: false,
            stackId: null,
            stackActive: true,
            panelId: null,
            floating: true,
          });
        }
      }
      for (const ch of node.children ?? []) {
        walk(ch, nextHiddenAncestors, node, nextPanelId);
      }
    };
    walk(tree, [], null, null);
    return map;
  }

  getModBlocks(modName) {
    return this.collectLayoutBlocks().get(modName) ?? [];
  }

  isModHidden(blocks) {
    if (!blocks || !blocks.length) return false;
    return blocks.every((b) => b.hidden || b.parentHidden || (b.inStack && !b.stackActive));
  }

  toggleModVisibility(mod, cx) {
    if (!mod || mod.disabled || mod.isSelf) return;
    const blocks = this.getModBlocks(mod.name);
    if (!blocks.length) return;
    const currentlyHidden = this.isModHidden(blocks);

    if (currentlyHidden) {
      for (const b of blocks) {
        for (const ancId of b.ancestorHiddenIds) run("layout.show", { id: ancId });
        if (b.hidden) run("layout.show", { id: b.id });
        if (b.inStack && b.stackId) run("layout.select", { stack: b.stackId, child: b.id });
      }
      if (mod.name === "sero-boss") this.syncBossPlacement(mod, "sidebar");
      this.setNotice("ok", `"${mod.title}" gösterildi.`);
    } else {
      for (const b of blocks) {
        if (b.inStack && b.panelId) run("layout.hide", { id: b.panelId });
        else run("layout.hide", { id: b.id });
      }
      if (mod.name === "sero-boss") this.syncBossPlacement(mod, "popup");
      this.setNotice(
        "ok",
        mod.name === "sero-chrome"
          ? `"${mod.title}" gizlendi. Ayarları her zaman ${formatKeyCombo("cmd-alt-,")} ile açıp geri gösterebilirsin.`
          : `"${mod.title}" gizlendi.`,
      );
    }

    cx.notify();
    cx.spawn(async (cx) => {
      await cx.sleep(120);
      cx.notify();
    });
  }

  syncBossPlacement(mod, placement) {
    if (!mod?.manifestPath || !mod?.manifest) return;
    const clone = JSON.parse(JSON.stringify(mod.manifest));
    setPath(clone, "settings.placement", placement);
    const nextRaw = `${JSON.stringify(clone, null, 2)}\n`;
    writeTextFile(mod.manifestPath, nextRaw, mod.raw)
      .then(() => {
        mod.manifest = clone;
        mod.raw = nextRaw;
      })
      .catch(() => {});
  }

  showAllHiddenMods(cx) {
    const blocksByMod = this.collectLayoutBlocks();
    const optionalIds = new Set(["panel", "sero-boss-panel", "sero-boss-right-panel"]);
    const toShow = [];
    for (const [modName, blocks] of blocksByMod.entries()) {
      if (modName === SELF_MOD) continue;
      for (const b of blocks) {
        if (b.hidden && !optionalIds.has(b.id)) toShow.push(b.id);
        for (const ancId of b.ancestorHiddenIds) {
          if (!optionalIds.has(ancId)) toShow.push(ancId);
        }
      }
    }
    const unique = Array.from(new Set(toShow));
    if (!unique.length) {
      this.setNotice("ok", "Gizli ana modül bloğu yok.");
      cx.notify();
      return;
    }
    for (const id of unique) run("layout.show", { id });
    this.setNotice("ok", `${unique.length} gizli modül bloğu tekrar gösterildi.`);
    cx.notify();
    cx.spawn(async (cx) => {
      await cx.sleep(120);
      cx.notify();
    });
  }

  collectShortcutUsage(keysData) {
    const map = new Map();
    if (!isObj(keysData)) return map;
    for (const section of Object.values(keysData)) {
      if (!isObj(section)) continue;
      for (const [combo, action] of Object.entries(section)) {
        if (typeof action === "string" && action.startsWith("mod.open:")) {
          const modName = action.slice("mod.open:".length).trim();
          if (!modName) continue;
          if (!map.has(modName)) map.set(modName, []);
          map.get(modName).push(formatKeyCombo(combo));
        }
      }
    }
    return map;
  }

  ensureModInputs(mod) {
    if (!mod || mod.disabled || !mod.fields.length) return;
    for (const f of mod.fields) {
      if (f.type === "boolean" || f.type === "choice") continue;
      const id = `${mod.name}:${f.key}`;
      const cur = getPath(mod.manifest?.settings, f.key);
      const shown = showInputValue(cur !== undefined ? cur : f.default);
      if (!this.settingInputs[id]) {
        const st = InputState.new({ value: shown, placeholder: f.default !== undefined ? String(f.default) : "" });
        st.on("blur", (_e, cx) => this.commitFieldInput(mod.name, f, cx));
        st.on("submit", (_e, cx) => this.commitFieldInput(mod.name, f, cx));
        this.settingInputs[id] = { state: st, lastSynced: shown };
      } else if (this.settingInputs[id].lastSynced !== shown) {
        this.settingInputs[id].state.set_value(shown);
        this.settingInputs[id].lastSynced = shown;
      }
    }
  }

  async loadAll() {
    this.loading = true;
    try {
      const root = appHome();
      const [installedData, keysData, verData, appSettingsData] = await Promise.all([
        this.readJson(`${root}/installed.json`),
        this.readJson(`${root}/keys.json`),
        this.readJson(`${root}/serodr-version.json`),
        this.readJson(`${root}/settings.json`),
      ]);

      if (verData?.surum) this.versionText = `SeroDr v${verData.surum}`;

      const shippedSet = new Set(Object.keys(isObj(installedData) ? installedData : {}).filter((k) => !k.startsWith("layout:")));
      const usageMap = this.collectLayoutUsage();
      const shortcutMap = this.collectShortcutUsage(keysData);

      // 1) Modülleri yükle (mods/ ve mods-disabled/)
      const mods = [];
      const readModDir = async (baseDir, disabled) => {
        let entries = [];
        try {
          entries = await fs.readdir(baseDir, { withFileTypes: true });
        } catch {
          return;
        }
        const names = entries.filter((e) => e.isDirectory()).map((e) => e.name).sort((a, b) => a.localeCompare(b));
        for (const name of names) {
          const dirPath = `${baseDir}/${name}`;
          const manifestPath = `${dirPath}/mod.json`;
          let raw = null;
          try {
            raw = await readTextFile(manifestPath);
          } catch {}
          let manifest = null;
          let jsonError = null;
          if (raw !== null) {
            try {
              manifest = JSON.parse(raw);
            } catch (e) {
              jsonError = `mod.json geçersiz: ${e.message}`;
            }
          }
          const schema = await this.readJson(`${dirPath}/mod.schema.json`);
          const fields = disabled ? [] : buildFields(schema, manifest?.settings);
          const about = await this.readModAbout(dirPath, manifest);
          const places = Array.from(usageMap.get(name) ?? []);
          const shortcuts = shortcutMap.get(name) ?? [];
          const attached = !disabled && (places.length > 0 || shortcuts.length > 0);
          const protectedReason = protectedModReason(name);
          mods.push({
            name,
            title: typeof manifest?.title === "string" && manifest.title.trim() ? manifest.title.trim() : prettyName(name),
            version: manifest?.version ?? null,
            dirPath,
            manifestPath,
            raw,
            manifest,
            jsonError,
            schema,
            fields,
            about,
            places,
            shortcuts,
            attached,
            shipped: shippedSet.has(name),
            disabled,
            isSelf: name === SELF_MOD,
            protected: Boolean(protectedReason),
            protectedReason,
          });
        }
      };

      await readModDir(`${root}/mods`, false);
      await readModDir(`${root}/mods-disabled`, true);
      mods.sort((a, b) => {
        if (a.disabled !== b.disabled) return a.disabled ? 1 : -1;
        if (a.protected !== b.protected) return a.protected ? 1 : -1;
        if (a.attached !== b.attached) return a.attached ? -1 : 1;
        return a.title.localeCompare(b.title);
      });
      this.mods = mods;

      // Önceden oluşturulmuş mod ayarı inputlarını yeni değerlerle eşitle
      // (InputState.new canlı host çağrısı ister; yeni inputlar mod sekmesine tıklanınca ensureModInputs ile açılır.)
      for (const m of mods) {
        if (m.disabled || !m.fields.length) continue;
        for (const f of m.fields) {
          if (f.type === "boolean" || f.type === "choice") continue;
          const id = `${m.name}:${f.key}`;
          const existing = this.settingInputs[id];
          if (!existing) continue;
          const cur = getPath(m.manifest?.settings, f.key);
          const shown = showInputValue(cur !== undefined ? cur : f.default);
          if (existing.lastSynced !== shown) {
            try {
              existing.state.set_value(shown);
              existing.lastSynced = shown;
            } catch {}
          }
        }
      }

      // 2) Temaları yükle (themes/*.json)
      const themes = [];
      const themesDir = `${root}/themes`;
      let themeFiles = [];
      try {
        const entries = await fs.readdir(themesDir, { withFileTypes: true });
        themeFiles = entries
          .filter((e) => !e.isDirectory() && e.name.endsWith(".json"))
          .map((e) => e.name)
          .sort((a, b) => a.localeCompare(b));
      } catch {}

      const activeFromLayout = settings()?.dark === false ? layout()?.theme?.light : layout()?.theme?.dark;
      this.activeThemeName = shared("serodr.theme") || appSettingsData?.theme || activeFromLayout || null;
      const chromeMod = mods.find((m) => m.name === "sero-chrome");
      this.hideHerdrLayouts = chromeMod?.manifest?.settings?.hideHerdrLayouts !== false;

      for (const file of themeFiles) {
        const id = file.replace(/\.json$/i, "");
        const filePath = `${themesDir}/${file}`;
        const data = await this.readJson(filePath);
        const colors = isObj(data?.colors) ? data.colors : {};
        const light = isLightThemeData(data);
        const swatches = [
          { label: "Tuval", hex: colors.canvas || data?.background || "#18181b" },
          { label: "Kenar", hex: colors.chrome || data?.background || "#202024" },
          { label: "Yüzey", hex: colors.surface || data?.background || "#242428" },
          { label: "Metin", hex: data?.foreground || "#e4e4e7" },
          { label: "Vurgu", hex: colors.accent || "#38bdf8" },
          { label: "Başarı", hex: colors.done || "#22c55e" },
          { label: "Uyarı", hex: colors.working || "#eab308" },
          { label: "Hata", hex: colors.blocked || "#ef4444" },
        ];
        themes.push({
          id,
          file,
          filePath,
          title: typeof data?.name === "string" && data.name.trim() ? data.name.trim() : prettyName(id),
          light,
          invalid: !data,
          bg: data?.background || colors.surface || "#1e1e1e",
          fg: data?.foreground || "#d4d4d4",
          chrome: colors.chrome || colors.canvas || data?.background || "#181818",
          accent: colors.accent || "#60a5fa",
          swatches,
        });
      }
      this.themes = themes;

      // 3) Oturum yedeklerini yükle
      await this.loadBackups();

      // Seçili modül artık yoksa Modüller sekmesine dön
      if (this.section !== PAGE_MODS && this.section !== PAGE_THEMES && this.section !== PAGE_BACKUPS) {
        if (!mods.some((m) => !m.disabled && m.name === this.section && m.fields.length)) {
          this.section = PAGE_MODS;
        }
      }
    } catch (e) {
      this.setNotice("err", `Ayarlar yüklenirken hata: ${e?.message || e}`);
    } finally {
      this.loading = false;
    }
  }

  // --- Oturum Yedekleme İşlemleri -----------------------------------------

  async runBackupTool(args) {
    const script = `${appHome().replace(/\\/g, "/")}/mods/${SELF_MOD}/backup.py`;
    const r = await exec("python3", [script, ...args], { timeout: 60000 }).catch((e) => ({ code: 1, stderr: String(e) }));
    const out = (r?.stdout || "").trim();
    if (!out) return { status: "error", message: (r?.stderr || "Yedekleme aracı yanıt vermedi.").trim().slice(0, 180) };
    try {
      return JSON.parse(out.split("\n").pop());
    } catch {
      return { status: "error", message: out.slice(0, 180) };
    }
  }

  async loadBackups() {
    const res = await this.runBackupTool(["list"]);
    if (res?.status === "ok") {
      this.backups = Array.isArray(res.backups) ? res.backups : [];
      if (res.root) this.backupRoot = res.root;
    }
  }

  createSessionBackup(cx) {
    if (this.busyKey) return;
    this.busyKey = "backup:create";
    this.confirmRestoreBackup = null;
    this.confirmDeleteBackup = null;
    cx.notify();

    cx.spawn(async (cx) => {
      try {
        const args = ["create"];
        if (this.backupNote.trim()) args.push("--note", this.backupNote.trim());
        const res = await this.runBackupTool(args);
        if (res?.status === "ok") {
          this.backups = Array.isArray(res.backups) ? res.backups : this.backups;
          this.backupNote = "";
          this.backupNoteInput.set_value("");
          this.setNotice("ok", `Oturum yedeği alındı: ${res.backup?.id} (${res.backup?.size_text || ""})`);
        } else {
          this.setNotice("err", `Yedek alınamadı: ${res?.message || "bilinmeyen hata"}`);
        }
      } catch (e) {
        this.setNotice("err", `Yedek alınamadı: ${e.message || e}`);
      } finally {
        this.busyKey = null;
        cx.notify();
      }
    });
  }

  restoreSessionBackup(item, cx) {
    if (this.busyKey) return;
    this.busyKey = `backup:restore:${item.id}`;
    this.confirmRestoreBackup = null;
    cx.notify();

    cx.spawn(async (cx) => {
      try {
        const res = await this.runBackupTool(["restore", "--id", item.id]);
        if (res?.status === "ok") {
          this.backups = Array.isArray(res.backups) ? res.backups : this.backups;
          this.setNotice("ok", `"${item.id}" geri yüklendi (önce güvenlik yedeği alındı). Canlı oturumlar için Herdr'i yeniden başlat.`);
        } else {
          this.setNotice("err", `Geri yüklenemedi: ${res?.message || "bilinmeyen hata"}`);
        }
      } catch (e) {
        this.setNotice("err", `Geri yüklenemedi: ${e.message || e}`);
      } finally {
        this.busyKey = null;
        cx.notify();
      }
    });
  }

  deleteSessionBackup(item, cx) {
    if (this.busyKey) return;
    this.busyKey = `backup:delete:${item.id}`;
    this.confirmDeleteBackup = null;
    cx.notify();

    cx.spawn(async (cx) => {
      try {
        const res = await this.runBackupTool(["delete", "--id", item.id]);
        if (res?.status === "ok") {
          this.backups = Array.isArray(res.backups) ? res.backups : this.backups;
          this.setNotice("ok", `"${item.id}" yedeği silindi.`);
        } else {
          this.setNotice("err", `Silinemedi: ${res?.message || "bilinmeyen hata"}`);
        }
      } catch (e) {
        this.setNotice("err", `Silinemedi: ${e.message || e}`);
      } finally {
        this.busyKey = null;
        cx.notify();
      }
    });
  }

  openBackupFolder() {
    const dir = this.backupRoot;
    if (!dir || dir.startsWith("~")) return;
    const platform = window()?.platform;
    const [cmd, args] = platform === "macos" ? ["open", ["--", dir]] : platform === "windows" ? ["explorer.exe", [dir.replace(/\//g, "\\")]] : ["xdg-open", [dir]];
    exec(cmd, args).catch(() => {});
  }

  // --- Modül İşlemleri ----------------------------------------------------

  currentLayoutName() {
    const fromShared = shared("layout");
    if (typeof fromShared === "string" && fromShared.trim()) return fromShared.trim();
    const s = settings();
    if (typeof s?.layout === "string" && s.layout.trim()) return s.layout.trim();
    return "serodr";
  }

  async reloadCurrentLayoutUi(prevTheme = null) {
    const curLayout = this.currentLayoutName();
    const shippedLayouts = new Set(["main", "terminals", "win98"]);
    if (!shippedLayouts.has(curLayout)) {
      const tree = await this.readJson(`${appHome()}/layouts/${curLayout}.json`);
      if (isObj(tree)) {
        run("layout.set", { layout: tree });
      }
    }
    const themeToApply = prevTheme || this.activeThemeName;
    if (themeToApply) run("app.theme", { name: themeToApply });
    return curLayout;
  }

  async detachModFromLayouts(modName) {
    const root = appHome();
    const layoutsDir = `${root}/layouts`;
    const touched = [];
    try {
      const entries = await fs.readdir(layoutsDir, { withFileTypes: true });
      for (const e of entries) {
        if (e.isDirectory() || !e.name.endsWith(".json")) continue;
        const p = `${layoutsDir}/${e.name}`;
        const raw = await readTextFile(p);
        if (!raw) continue;
        let tree = null;
        try {
          tree = JSON.parse(raw);
        } catch {
          continue;
        }
        if (pruneModFromTree(tree, modName)) {
          await fs.writeFile(p, JSON.stringify(tree, null, 2) + "\n");
          touched.push(e.name.replace(/\.json$/i, ""));
        }
      }
    } catch {}
    return touched;
  }

  toggleModEnabled(mod, cx) {
    if (this.busyKey || mod.isSelf || mod.protected || !isSafeName(mod.name)) return;
    this.busyKey = `toggle:${mod.name}`;
    this.confirmRemoveMod = null;
    cx.notify();

    cx.spawn(async (cx) => {
      try {
        const root = appHome();
        const prevTheme = this.activeThemeName;
        const disabledDir = `${root}/mods-disabled`;
        await fs.mkdir(disabledDir, { recursive: true });
        let touchedLayouts = [];
        if (mod.disabled) {
          const { program, args } = movePathCmd(`${disabledDir}/${mod.name}`, `${root}/mods/${mod.name}`);
          const res = await exec(program, args, { timeout: 15000 });
          if (res && res.code !== 0) throw new Error(res.stderr || `Çıkış kodu ${res.code}`);
          this.setNotice("ok", `"${mod.title}" etkinleştirildi.`);
        } else {
          if (mod.places.length > 0 && !SERODR_CORE_MODS.has(mod.name)) {
            touchedLayouts = await this.detachModFromLayouts(mod.name);
          }
          const { program, args } = movePathCmd(`${root}/mods/${mod.name}`, `${disabledDir}/${mod.name}`);
          const res = await exec(program, args, { timeout: 15000 });
          if (res && res.code !== 0) throw new Error(res.stderr || `Çıkış kodu ${res.code}`);
          this.setNotice(
            "ok",
            touchedLayouts.length
              ? `"${mod.title}" devre dışı bırakıldı ve düzenden (${touchedLayouts.join(", ")}) çıkarıldı.`
              : `"${mod.title}" devre dışı bırakıldı (mods-disabled/).`,
          );
        }
        await this.loadAll();
        if (touchedLayouts.length) {
          await this.reloadCurrentLayoutUi(prevTheme);
        } else if (prevTheme) {
          run("app.theme", { name: prevTheme });
        }
      } catch (e) {
        this.setNotice("err", `İşlem başarısız: ${e.message || e}`);
      } finally {
        this.busyKey = null;
        cx.notify();
      }
    });
  }

  removeMod(mod, cx) {
    if (this.busyKey || mod.isSelf || mod.protected || !isSafeName(mod.name)) return;
    this.busyKey = `rm-mod:${mod.name}`;
    this.confirmRemoveMod = null;
    cx.notify();

    cx.spawn(async (cx) => {
      try {
        const root = appHome();
        const prevTheme = this.activeThemeName;
        const expected = `${root}/${mod.disabled ? "mods-disabled" : "mods"}/${mod.name}`;
        if (mod.dirPath !== expected) throw new Error("Güvenlik kontrolü: geçersiz mod yolu.");
        let touchedLayouts = [];
        if (!mod.disabled) {
          touchedLayouts = await this.detachModFromLayouts(mod.name);
        }
        const { program, args } = removePathCmd(mod.dirPath);
        const res = await exec(program, args, { timeout: 15000 });
        if (res && res.code !== 0) throw new Error(res.stderr || `Çıkış kodu ${res.code}`);
        this.setNotice(
          "ok",
          touchedLayouts.length
            ? `"${mod.title}" kaldırıldı ve düzenden (${touchedLayouts.join(", ")}) temizlendi.`
            : `"${mod.title}" kalıcı olarak kaldırıldı.`,
        );
        await this.loadAll();
        if (touchedLayouts.length) {
          await this.reloadCurrentLayoutUi(prevTheme);
        } else if (prevTheme) {
          run("app.theme", { name: prevTheme });
        }
      } catch (e) {
        this.setNotice("err", `Modül kaldırılamadı: ${e.message || e}`);
      } finally {
        this.busyKey = null;
        cx.notify();
      }
    });
  }

  // --- Tema İşlemleri -----------------------------------------------------

  applyTheme(item, cx) {
    if (this.busyKey || item.invalid) return;
    const want = item.light ? "light" : "dark";
    this.activeThemeName = item.id;
    setShared("serodr.theme", item.id);
    setShared(want === "light" ? "serodr.lastLight" : "serodr.lastDark", item.id);
    run("app.theme", { name: item.id });
    this.setNotice("ok", `"${item.title}" teması uygulandı.`);
    cx.notify();

    cx.spawn(async () => {
      try {
        const p = `${appHome()}/settings.json`;
        const raw = await readTextFile(p);
        const data = raw ? JSON.parse(raw) : {};
        if (data.appearance !== want) {
          data.appearance = want;
          await writeTextFile(p, JSON.stringify(data, null, 2) + "\n", raw);
        }
      } catch {}
    });
  }

  removeTheme(item, cx) {
    if (this.busyKey || !isSafeName(item.file)) return;
    if (this.themes.length <= 1) {
      this.setNotice("err", "Son kalan tema silinemez.");
      this.confirmRemoveTheme = null;
      cx.notify();
      return;
    }
    this.busyKey = `rm-theme:${item.id}`;
    this.confirmRemoveTheme = null;
    cx.notify();

    cx.spawn(async (cx) => {
      try {
        const expected = `${appHome()}/themes/${item.file}`;
        if (item.filePath !== expected) throw new Error("Güvenlik kontrolü: geçersiz tema yolu.");

        // Aktif tema siliniyorsa önce başka bir temaya geç
        if (this.activeThemeName === item.id) {
          const fallback = this.themes.find((th) => th.id !== item.id && !th.invalid);
          if (fallback) {
            const want = fallback.light ? "light" : "dark";
            this.activeThemeName = fallback.id;
            setShared("serodr.theme", fallback.id);
            run("app.theme", { name: fallback.id });
            try {
              const p = `${appHome()}/settings.json`;
              const raw = await readTextFile(p);
              const data = raw ? JSON.parse(raw) : {};
              data.appearance = want;
              await writeTextFile(p, JSON.stringify(data, null, 2) + "\n", raw);
            } catch {}
          }
        }

        await fs.unlink(item.filePath);
        this.setNotice("ok", `"${item.title}" teması kaldırıldı.`);
        await this.loadAll();
      } catch (e) {
        this.setNotice("err", `Tema kaldırılamadı: ${e.message || e}`);
      } finally {
        this.busyKey = null;
        cx.notify();
      }
    });
  }

  // --- Mod Ayar İşlemleri -------------------------------------------------

  saveModSetting(modName, field, newValue, cx) {
    cx.spawn(async (cx) => {
      const mod = this.mods.find((m) => m.name === modName && !m.disabled);
      if (!mod || mod.jsonError || !mod.manifest) return;
      try {
        const clone = JSON.parse(JSON.stringify(mod.manifest));
        if (!isObj(clone.settings)) clone.settings = {};
        if (newValue === undefined || JSON.stringify(newValue) === JSON.stringify(field.default)) {
          deletePath(clone.settings, field.key);
          if (!Object.keys(clone.settings).length) delete clone.settings;
        } else {
          setPath(clone.settings, field.key, newValue);
        }
        const nextRaw = `${JSON.stringify(clone, null, 2)}\n`;
        await writeTextFile(mod.manifestPath, nextRaw, mod.raw);
        mod.raw = nextRaw;
        mod.manifest = clone;
        delete this.settingErrors[`${modName}:${field.key}`];
        const box = this.settingInputs[`${modName}:${field.key}`];
        if (box) box.lastSynced = showInputValue(newValue !== undefined ? newValue : field.default);
        this.setNotice("ok", `${mod.title} → "${field.title}" kaydedildi.`);
      } catch (e) {
        this.settingErrors[`${modName}:${field.key}`] = `Kaydedilemedi: ${e.message || e}`;
      }
      cx.notify();
    });
  }

  commitFieldInput(modName, field, cx) {
    const id = `${modName}:${field.key}`;
    const box = this.settingInputs[id];
    if (!box) return;
    const rawText = box.state.value();
    const parsed = parseFieldInput(field, rawText);
    if (parsed.error) {
      this.settingErrors[id] = parsed.error;
      cx.notify();
      return;
    }
    delete this.settingErrors[id];
    this.saveModSetting(modName, field, parsed.value, cx);
  }

  resetAllModSettings(mod, cx) {
    if (!mod || !mod.manifest) return;
    cx.spawn(async (cx) => {
      try {
        const clone = JSON.parse(JSON.stringify(mod.manifest));
        delete clone.settings;
        const nextRaw = `${JSON.stringify(clone, null, 2)}\n`;
        await writeTextFile(mod.manifestPath, nextRaw, mod.raw);
        await this.loadAll();
        this.setNotice("ok", `"${mod.title}" ayarları varsayılana döndürüldü.`);
      } catch (e) {
        this.setNotice("err", `Sıfırlanamadı: ${e.message || e}`);
      }
      cx.notify();
    });
  }

  // --- UI Bileşenleri -----------------------------------------------------

  pill(t, id, label, active, onClick) {
    return div()
      .id(id)
      .px(10)
      .py(4)
      .rounded(6)
      .cursor_pointer()
      .text_size(12)
      .font_medium()
      .bg(active ? t.accent : t.raised)
      .text_color(active ? t.accent_foreground : t.muted)
      .border(1)
      .border_color(active ? t.accent : t.border)
      .when(!active, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .on_click(onClick)
      .child(label);
  }

  badge(t, text, tone = "neutral") {
    let bg = t.canvas;
    let fg = t.dim;
    let border = t.border;
    if (tone === "ok") {
      fg = t.done;
      border = t.done;
    } else if (tone === "warn") {
      fg = t.working;
      border = t.working;
    } else if (tone === "err") {
      fg = t.blocked;
      border = t.blocked;
    } else if (tone === "accent") {
      fg = t.accent;
      border = t.accent;
    }
    return div()
      .px(7)
      .py(2)
      .rounded(4)
      .bg(bg)
      .border(1)
      .border_color(border)
      .text_size(11)
      .text_color(fg)
      .child(text);
  }

  actionBtn(t, id, label, onClick, { kind = "neutral", icon = null, disabled = false, tip = null } = {}) {
    let bg = t.surface;
    let fg = t.foreground;
    let border = t.border;
    let hoverBg = t.hover;
    if (kind === "primary") {
      bg = t.accent;
      fg = t.accent_foreground;
      border = t.accent;
      hoverBg = t.accent;
    } else if (kind === "danger") {
      bg = t.surface;
      fg = t.blocked;
      border = t.blocked;
      hoverBg = t.hover;
    } else if (kind === "danger-solid") {
      bg = t.blocked;
      fg = t.canvas;
      border = t.blocked;
      hoverBg = t.blocked;
    }
    return h_flex()
      .id(id)
      .px(10)
      .py(5)
      .gap(6)
      .items_center()
      .rounded(6)
      .border(1)
      .border_color(border)
      .bg(bg)
      .text_size(12)
      .font_medium()
      .text_color(disabled ? t.dim : fg)
      .when(disabled, (el) => el.opacity(0.5))
      .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.bg(hoverBg)).on_click(onClick))
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .when(Boolean(icon), (el) => el.child(svg(I(icon)).size(13)))
      .child(label);
  }

  // --- Sol Menü -----------------------------------------------------------

  renderSidebar(t) {
    const attachedCount = this.mods.filter((m) => m.attached).length;
    const configurableMods = this.mods.filter((m) => !m.disabled && m.fields.length > 0);

    const navItem = (id, label, icon, count, active, onClick) =>
      h_flex()
        .id(id)
        .w_full()
        .px(10)
        .py(7)
        .gap(8)
        .items_center()
        .rounded(6)
        .cursor_pointer()
        .when(active, (el) => el.bg(t.selected))
        .text_color(active ? t.foreground : t.muted)
        .when(!active, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
        .on_click(onClick)
        .when(Boolean(icon), (el) => el.child(svg(I(icon)).size(14).flex_none()))
        .child(div().flex_1().min_w(0).truncate().text_size(13).font_medium().child(label))
        .when(count !== null && count !== undefined, (el) =>
          el.child(div().px(6).py(1).rounded(99).bg(t.canvas).text_size(11).text_color(t.dim).child(String(count))),
        );

    return v_flex()
      .w(228)
      .flex_none()
      .h_full()
      .bg(t.chrome)
      .border_r(1)
      .border_color(t.border)
      .child(
        v_flex()
          .p(10)
          .gap(4)
          .child(div().px(8).py(4).text_size(11).font_semibold().text_color(t.dim).child("YÖNETİM"))
          .child(
            navItem("nav-mods", "Modüller", "layers", `${attachedCount}/${this.mods.length}`, this.section === PAGE_MODS, (_e, cx) => {
              this.section = PAGE_MODS;
              this.confirmRemoveMod = null;
              cx.notify();
            }),
          )
          .child(
            navItem("nav-themes", "Temalar", "palette", this.themes.length, this.section === PAGE_THEMES, (_e, cx) => {
              this.section = PAGE_THEMES;
              this.confirmRemoveTheme = null;
              cx.notify();
            }),
          )
          .child(
            navItem("nav-backups", "Oturum Yedeği", "archive", this.backups.length, this.section === PAGE_BACKUPS, (_e, cx) => {
              this.section = PAGE_BACKUPS;
              this.confirmRestoreBackup = null;
              this.confirmDeleteBackup = null;
              cx.notify();
            }),
          ),
      )
      .child(div().h(1).mx(12).bg(t.border))
      .child(div().px(18).pt(10).pb(4).text_size(11).font_semibold().text_color(t.dim).child("MOD AYARLARI"))
      .child(
        div()
          .relative()
          .flex_1()
          .min_h(0)
          .child(
            v_flex()
              .id("sbs-nav-mods")
              .size_full()
              .overflow_y_scroll()
              .px(10)
              .pb(10)
              .gap(2)
              .when(configurableMods.length === 0, (el) =>
                el.child(div().px(8).py(6).text_size(12).text_color(t.dim).child("Ayarlanabilir mod yok.")),
              )
              .children(
                configurableMods.map((m) =>
                  navItem(`nav-mod-${m.name}`, m.title, "sliders", m.fields.length, this.section === m.name, (_e, cx) => {
                    this.ensureModInputs(m);
                    this.section = m.name;
                    cx.notify();
                  }),
                ),
              ),
          )
          .child(Scrollbar.vertical("sbs-nav-mods").mode("always").absolute().inset_0()),
      )
      .child(
        v_flex()
          .px(14)
          .py(10)
          .border_t(1)
          .border_color(t.border)
          .gap(2)
          .child(div().text_size(11.5).font_medium().text_color(t.muted).child(this.versionText))
          .child(div().text_size(11).text_color(t.dim).child("Sercan ÖZDEMİR (@BeNKaYS)")),
      );
  }

  // --- Modüller Sayfası ---------------------------------------------------

  renderModsPage(t) {
    const blocksByMod = this.collectLayoutBlocks();
    const isHiddenMod = (m) => !m.disabled && !m.isSelf && this.isModHidden(blocksByMod.get(m.name));
    const q = this.modQuery.trim().toLowerCase();
    const filtered = this.mods.filter((m) => {
      if (this.modFilter === "attached" && !m.attached) return false;
      if (this.modFilter === "hidden" && !isHiddenMod(m)) return false;
      if (this.modFilter === "custom" && (m.shipped || m.disabled)) return false;
      if (this.modFilter === "herdr" && !m.shipped) return false;
      if (this.modFilter === "protected" && !m.protected) return false;
      if (this.modFilter === "disabled" && !m.disabled) return false;
      if (!q) return true;
      const hay = `${m.title} ${m.name} ${m.about} ${m.protectedReason ?? ""} ${m.places.join(" ")} ${m.shortcuts.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });

    const counts = {
      all: this.mods.length,
      attached: this.mods.filter((m) => m.attached).length,
      hidden: this.mods.filter((m) => isHiddenMod(m)).length,
      custom: this.mods.filter((m) => !m.shipped && !m.disabled).length,
      herdr: this.mods.filter((m) => m.shipped).length,
      protected: this.mods.filter((m) => m.protected).length,
      disabled: this.mods.filter((m) => m.disabled).length,
    };

    return v_flex()
      .size_full()
      .min_h(0)
      .child(
        v_flex()
          .px(20)
          .pt(16)
          .pb(12)
          .gap(10)
          .border_b(1)
          .border_color(t.border)
          .child(
            h_flex()
              .items_center()
              .justify_between()
              .gap(12)
              .child(
                v_flex()
                  .gap(2)
                  .child(div().text_size(16).font_semibold().text_color(t.foreground).child("Bağlı ve Kurulu Modüller"))
                  .child(
                    div()
                      .text_size(12)
                      .text_color(t.dim)
                      .child("Düzendeki modülleri anında gizle/göster (korumalılar dahil), devre dışı bırak veya kaldır."),
                  ),
              )
              .child(
                this.actionBtn(
                  t,
                  "mods-show-all",
                  "Tümünü Göster",
                  (_e, cx) => this.showAllHiddenMods(cx),
                  { icon: "eye", tip: "Gizlenen tüm ana düzen bloklarını tek tıkla geri getir" },
                ),
              ),
          )
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(
                h_flex()
                  .flex_1()
                  .h(30)
                  .px(10)
                  .gap(8)
                  .items_center()
                  .rounded(6)
                  .bg(t.canvas)
                  .border(1)
                  .border_color(t.input)
                  .child(svg(I("search")).size(14).text_color(t.dim).flex_none())
                  .child(div().flex_1().min_w(0).child(Input.new(this.modSearch).h(24).w_full().text_color(t.foreground))),
              ),
          )
          .child(
            h_flex()
              .gap(6)
              .flex_wrap()
              .child(this.pill(t, "mf-all", `Tümü (${counts.all})`, this.modFilter === "all", (_e, cx) => { this.modFilter = "all"; cx.notify(); }))
              .child(this.pill(t, "mf-attached", `Bağlı (${counts.attached})`, this.modFilter === "attached", (_e, cx) => { this.modFilter = "attached"; cx.notify(); }))
              .child(this.pill(t, "mf-hidden", `Gizli (${counts.hidden})`, this.modFilter === "hidden", (_e, cx) => { this.modFilter = "hidden"; cx.notify(); }))
              .child(this.pill(t, "mf-custom", `Özel / SeroDr (${counts.custom})`, this.modFilter === "custom", (_e, cx) => { this.modFilter = "custom"; cx.notify(); }))
              .child(this.pill(t, "mf-herdr", `Herdr (${counts.herdr})`, this.modFilter === "herdr", (_e, cx) => { this.modFilter = "herdr"; cx.notify(); }))
              .child(this.pill(t, "mf-protected", `Korumalı (${counts.protected})`, this.modFilter === "protected", (_e, cx) => { this.modFilter = "protected"; cx.notify(); }))
              .child(this.pill(t, "mf-disabled", `Devre Dışı (${counts.disabled})`, this.modFilter === "disabled", (_e, cx) => { this.modFilter = "disabled"; cx.notify(); })),
          ),
      )
      .child(
        div()
          .relative()
          .flex_1()
          .min_h(0)
          .child(
            v_flex()
              .id("sbs-mods-list")
              .size_full()
              .overflow_y_scroll()
              .px(20)
              .py(14)
              .gap(10)
              .when(filtered.length === 0, (el) =>
                el.child(
                  div()
                    .p(24)
                    .rounded(8)
                    .bg(t.raised)
                    .border(1)
                    .border_color(t.border)
                    .text_size(13)
                    .text_color(t.dim)
                    .child("Bu filtreyle eşleşen modül bulunamadı."),
                ),
              )
              .children(filtered.map((m) => this.renderModCard(t, m))),
          )
          .child(Scrollbar.vertical("sbs-mods-list").mode("always").absolute().inset_0()),
      );
  }

  renderModCard(t, m) {
    const locked = Boolean(m.protected);
    const blocks = !m.disabled && !m.isSelf ? this.getModBlocks(m.name) : [];
    const canToggleVis = blocks.length > 0;
    const isHidden = canToggleVis && this.isModHidden(blocks);
    const dotColor = m.disabled || isHidden ? t.working : m.attached ? t.done : t.dim;
    const confirming = this.confirmRemoveMod === m.name;
    const isBusy = this.busyKey === `rm-mod:${m.name}` || this.busyKey === `toggle:${m.name}`;

    return v_flex()
      .p(12)
      .gap(8)
      .rounded(8)
      .bg(locked ? t.canvas : t.raised)
      .border(1)
      .border_color(confirming ? t.blocked : isHidden ? t.working : t.border)
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .gap(10)
          .child(
            h_flex()
              .items_center()
              .gap(8)
              .min_w(0)
              .flex_1()
              .child(div().size(8).rounded(99).bg(dotColor).flex_none())
              .child(div().text_size(13.5).font_semibold().text_color(locked && !canToggleVis ? t.muted : t.foreground).truncate().child(m.title))
              .child(div().text_size(11.5).text_color(t.dim).child(m.name))
              .when(Boolean(m.version), (el) => el.child(div().text_size(11).text_color(t.dim).child(`v${m.version}`))),
          )
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .flex_none()
              .when(!confirming && canToggleVis, (el) =>
                el.child(
                  this.actionBtn(
                    t,
                    `mod-vis-${m.name}`,
                    isHidden ? "Göster" : "Gizle",
                    (_e, cx) => this.toggleModVisibility(m, cx),
                    {
                      kind: isHidden ? "primary" : "neutral",
                      icon: isHidden ? "eye" : "eye-off",
                      disabled: isBusy,
                      tip: isHidden ? "Düzende tekrar görünür yap" : "Düzeni bozmadan geçici olarak gizle",
                    },
                  ),
                ),
              )
              .when(!confirming && !m.disabled && m.fields.length > 0, (el) =>
                el.child(
                  this.actionBtn(t, `mod-cfg-${m.name}`, "Ayarlar", (_e, cx) => {
                    this.ensureModInputs(m);
                    this.section = m.name;
                    cx.notify();
                  }, { icon: "sliders" }),
                ),
              )
              .when(locked && !canToggleVis, (el) =>
                el.child(
                  div()
                    .px(10)
                    .py(4)
                    .rounded(6)
                    .bg(t.raised)
                    .border(1)
                    .border_color(t.border)
                    .text_size(11.5)
                    .font_medium()
                    .text_color(t.dim)
                    .child("Korumalı"),
                ),
              )
              .when(!confirming && !locked, (el) =>
                el.child(
                  this.actionBtn(
                    t,
                    `mod-tog-${m.name}`,
                    m.disabled ? "Etkinleştir" : "Devre Dışı",
                    (_e, cx) => this.toggleModEnabled(m, cx),
                    { icon: "power", disabled: isBusy },
                  ),
                ),
              )
              .when(!confirming && !locked, (el) =>
                el.child(
                  this.actionBtn(
                    t,
                    `mod-rm-${m.name}`,
                    "Kaldır",
                    (_e, cx) => {
                      this.confirmRemoveMod = m.name;
                      cx.notify();
                    },
                    { kind: "danger", icon: "trash", disabled: isBusy },
                  ),
                ),
              )
              .when(confirming, (el) =>
                el
                  .child(
                    this.actionBtn(t, `mod-rm-ok-${m.name}`, isBusy ? "Siliniyor…" : "Evet, Kaldır", (_e, cx) => this.removeMod(m, cx), {
                      kind: "danger-solid",
                      disabled: isBusy,
                    }),
                  )
                  .child(
                    this.actionBtn(t, `mod-rm-no-${m.name}`, "İptal", (_e, cx) => {
                      this.confirmRemoveMod = null;
                      cx.notify();
                    }),
                  ),
              ),
          ),
      )
      .child(
        h_flex()
          .gap(6)
          .flex_wrap()
          .when(isHidden, (el) => el.child(this.badge(t, "Gizli", "warn")))
          .when(m.disabled, (el) => el.child(this.badge(t, "Devre Dışı", "warn")))
          .when(locked, (el) => el.child(this.badge(t, "Ana Yapı · Korumalı", "neutral")))
          .when(m.isSelf, (el) => el.child(this.badge(t, "Bu pencere", "neutral")))
          .when(SERODR_CORE_MODS.has(m.name), (el) => el.child(this.badge(t, "SeroDr Çekirdek", "neutral")))
          .when(m.shipped, (el) => el.child(this.badge(t, "Herdr yerleşik", "neutral")))
          .when(!m.shipped && !m.disabled, (el) => el.child(this.badge(t, "Özel / SeroDr", "neutral")))
          .children(m.places.map((p) => this.badge(t, p, locked ? "neutral" : "ok")))
          .children(m.shortcuts.map((s) => this.badge(t, `Kısayol: ${s}`, locked ? "neutral" : "accent")))
          .when(!m.disabled && !m.attached, (el) => el.child(this.badge(t, "Düzene bağlı değil", "neutral"))),
      )
      .when(Boolean(m.about), (el) =>
        el.child(div().text_size(12).text_color(locked ? t.dim : t.muted).child(m.about)),
      )
      .when(Boolean(m.protectedReason), (el) =>
        el.child(div().text_size(11.5).text_color(t.dim).child(m.protectedReason)),
      )
      .when(confirming, (el) =>
        el.child(
          div()
            .text_size(11.5)
            .text_color(t.blocked)
            .child(
              SERODR_CORE_MODS.has(m.name)
                ? "DİKKAT: Bu modül SeroDr arayüzünün ana iskeletidir (sol çubuk / sekmeler). Kaldırırsan SeroDr düzeni bozulur!"
                : m.shipped
                  ? "Uyarı: Bu modül Herdr yerleşik paketine ait. Silersen ilgili panel boş kalabilir."
                  : `Klasör silinecek ve aktif düzendeki bloğu temizlenecek: ${m.dirPath}`,
            ),
        ),
      );
  }

  toggleHerdrLayouts(nextHide, cx) {
    if (this.busyKey) return;
    this.busyKey = "herdr-layouts";
    cx.notify();
    const isHerdrLayoutFile = (name) => /^(win98|terminals|main|main-edited(?:-\d+)?)\.(json|svg)$/i.test(name);

    cx.spawn(async (cx) => {
      try {
        const root = appHome();
        const chromeManifestPath = `${root}/mods/sero-chrome/mod.json`;
        let raw = null;
        let manifest = { place: "none", title: "Sero Chrome" };
        try {
          raw = await readTextFile(chromeManifestPath);
          if (raw) manifest = JSON.parse(raw);
        } catch {}
        setPath(manifest, "settings.hideHerdrLayouts", Boolean(nextHide));
        await writeTextFile(chromeManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, raw);

        const layoutsDir = `${root}/layouts`;
        const disabledDir = `${root}/layouts-disabled`;
        if (nextHide) {
          let moved = 0;
          try {
            const entries = await fs.readdir(layoutsDir, { withFileTypes: true });
            const targets = entries.filter((e) => !e.isDirectory() && isHerdrLayoutFile(e.name)).map((e) => e.name);
            if (targets.length) {
              await fs.mkdir(disabledDir, { recursive: true });
              for (const name of targets) {
                try {
                  const buf = await fs.readFile(`${layoutsDir}/${name}`);
                  await fs.writeFile(`${disabledDir}/${name}`, buf);
                  await fs.unlink(`${layoutsDir}/${name}`);
                  moved++;
                } catch {}
              }
            }
          } catch {}
          try { await fs.unlink(`${root}/themes/win98.json`); } catch {}
          try { await fs.unlink(`${root}/themes/atom-one-dark.json`); } catch {} // Herdr writes it back on every start
          try {
            if (await fs.exists(`${root}/mods/win98`)) {
              const { program, args } = removePathCmd(`${root}/mods/win98`);
              await exec(program, args, { timeout: 5000 });
            }
          } catch {}
          this.hideHerdrLayouts = true;
          this.setNotice("ok", `Herdr varsayılan düzenleri devre dışı bırakıldı (${moved} dosya gizlendi).`);
        } else {
          let restored = 0;
          try {
            const entries = await fs.readdir(disabledDir, { withFileTypes: true });
            for (const e of entries) {
              if (e.isDirectory() || !isHerdrLayoutFile(e.name)) continue;
              try {
                const buf = await fs.readFile(`${disabledDir}/${e.name}`);
                await fs.writeFile(`${layoutsDir}/${e.name}`, buf);
                await fs.unlink(`${disabledDir}/${e.name}`);
                restored++;
              } catch {}
            }
          } catch {}
          this.hideHerdrLayouts = false;
          this.setNotice("ok", `Herdr varsayılan düzenleri etkinleştirildi (${restored} dosya geri alındı).`);
        }
      } catch (e) {
        this.setNotice("err", `Herdr düzen ayarı güncellenemedi: ${e?.message || e}`);
      } finally {
        this.busyKey = null;
        cx.notify();
      }
    });
  }

  // --- Temalar Sayfası ----------------------------------------------------

  renderThemesPage(t) {
    const q = this.themeQuery.trim().toLowerCase();
    const filtered = this.themes.filter((th) => {
      if (this.themeFilter === "dark" && th.light) return false;
      if (this.themeFilter === "light" && !th.light) return false;
      if (!q) return true;
      return `${th.title} ${th.id} ${th.file}`.toLowerCase().includes(q);
    });

    const darkCount = this.themes.filter((th) => !th.light).length;
    const lightCount = this.themes.filter((th) => th.light).length;

    return v_flex()
      .size_full()
      .min_h(0)
      .child(
        v_flex()
          .px(20)
          .pt(16)
          .pb(12)
          .gap(10)
          .border_b(1)
          .border_color(t.border)
          .child(
            v_flex()
              .gap(2)
              .child(div().text_size(16).font_semibold().text_color(t.foreground).child("Kurulu Temalar"))
              .child(
                div()
                  .text_size(12)
                  .text_color(t.dim)
                  .child("Renk paletlerini önizle, tek tıkla uygula veya istemediğin temayı kaldır."),
              ),
          )
          .child(
            h_flex()
              .p(10)
              .gap(12)
              .items_center()
              .justify_between()
              .rounded(8)
              .bg(t.raised)
              .border(1)
              .border_color(t.border)
              .child(
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(2)
                  .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Herdr Varsayılan Düzenleri"))
                  .child(
                    div()
                      .text_size(11.5)
                      .text_color(t.dim)
                      .child("Herdr 98, Terminals, main ve main-edited kopyalarını düzen seçicide ve ⌘⇧L geçişinde gizle/göster."),
                  ),
              )
              .child(
                h_flex()
                  .gap(6)
                  .flex_none()
                  .child(this.pill(t, "hl-off", "Devre Dışı", this.hideHerdrLayouts, (_e, cx) => this.toggleHerdrLayouts(true, cx)))
                  .child(this.pill(t, "hl-on", "Aktif", !this.hideHerdrLayouts, (_e, cx) => this.toggleHerdrLayouts(false, cx))),
              ),
          )
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(
                h_flex()
                  .flex_1()
                  .h(30)
                  .px(10)
                  .gap(8)
                  .items_center()
                  .rounded(6)
                  .bg(t.canvas)
                  .border(1)
                  .border_color(t.input)
                  .child(svg(I("search")).size(14).text_color(t.dim).flex_none())
                  .child(div().flex_1().min_w(0).child(Input.new(this.themeSearch).h(24).w_full().text_color(t.foreground))),
              ),
          )
          .child(
            h_flex()
              .gap(6)
              .child(this.pill(t, "tf-all", `Tümü (${this.themes.length})`, this.themeFilter === "all", (_e, cx) => { this.themeFilter = "all"; cx.notify(); }))
              .child(this.pill(t, "tf-dark", `Karanlık (${darkCount})`, this.themeFilter === "dark", (_e, cx) => { this.themeFilter = "dark"; cx.notify(); }))
              .child(this.pill(t, "tf-light", `Aydınlık (${lightCount})`, this.themeFilter === "light", (_e, cx) => { this.themeFilter = "light"; cx.notify(); })),
          ),
      )
      .child(
        div()
          .relative()
          .flex_1()
          .min_h(0)
          .child(
            v_flex()
              .id("sbs-themes-list")
              .size_full()
              .overflow_y_scroll()
              .px(20)
              .py(14)
              .gap(10)
              .when(filtered.length === 0, (el) =>
                el.child(
                  div()
                    .p(24)
                    .rounded(8)
                    .bg(t.raised)
                    .border(1)
                    .border_color(t.border)
                    .text_size(13)
                    .text_color(t.dim)
                    .child("Kurulu tema bulunamadı."),
                ),
              )
              .children(filtered.map((th) => this.renderThemeCard(t, th))),
          )
          .child(Scrollbar.vertical("sbs-themes-list").mode("always").absolute().inset_0()),
      );
  }

  renderThemeCard(t, th) {
    const isActive = this.activeThemeName === th.id;
    const confirming = this.confirmRemoveTheme === th.id;
    const isBusy = this.busyKey === `rm-theme:${th.id}`;

    return v_flex()
      .p(12)
      .gap(10)
      .rounded(8)
      .bg(t.raised)
      .border(1)
      .border_color(confirming ? t.blocked : isActive ? t.done : t.border)
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .gap(10)
          .child(
            h_flex()
              .items_center()
              .gap(8)
              .min_w(0)
              .flex_1()
              .child(div().text_size(14).font_semibold().text_color(t.foreground).truncate().child(th.title))
              .child(this.badge(t, th.light ? "Aydınlık" : "Karanlık", "neutral"))
              .when(isActive, (el) => el.child(this.badge(t, "Aktif", "ok")))
              .when(th.invalid, (el) => el.child(this.badge(t, "Bozuk JSON", "err")))
              .child(div().text_size(11.5).text_color(t.dim).child(th.file)),
          )
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .flex_none()
              .when(!confirming && !isActive && !th.invalid, (el) =>
                el.child(this.actionBtn(t, `th-use-${th.id}`, "Uygula", (_e, cx) => this.applyTheme(th, cx), { kind: "primary", icon: "check" })),
              )
              .when(!confirming && isActive, (el) =>
                el.child(this.actionBtn(t, `th-cur-${th.id}`, "Kullanımda", () => {}, { disabled: true, icon: "check" })),
              )
              .when(!confirming, (el) =>
                el.child(
                  this.actionBtn(
                    t,
                    `th-rm-${th.id}`,
                    "Kaldır",
                    (_e, cx) => {
                      this.confirmRemoveTheme = th.id;
                      cx.notify();
                    },
                    { kind: "danger", icon: "trash", disabled: isBusy || this.themes.length <= 1 },
                  ),
                ),
              )
              .when(confirming, (el) =>
                el
                  .child(
                    this.actionBtn(t, `th-rm-ok-${th.id}`, isBusy ? "Siliniyor…" : "Evet, Kaldır", (_e, cx) => this.removeTheme(th, cx), {
                      kind: "danger-solid",
                      disabled: isBusy,
                    }),
                  )
                  .child(
                    this.actionBtn(t, `th-rm-no-${th.id}`, "İptal", (_e, cx) => {
                      this.confirmRemoveTheme = null;
                      cx.notify();
                    }),
                  ),
              ),
          ),
      )
      .child(
        // Mini pencere önizleme + 8 renkli palet çubuğu
        h_flex()
          .gap(12)
          .items_center()
          .child(
            h_flex()
              .w(150)
              .h(34)
              .rounded(6)
              .overflow_hidden()
              .border(1)
              .border_color(t.border)
              .flex_none()
              .child(div().w(34).h_full().bg(th.chrome).border_r(1).border_color(t.border))
              .child(
                h_flex()
                  .flex_1()
                  .h_full()
                  .px(8)
                  .gap(6)
                  .items_center()
                  .bg(th.bg)
                  .child(div().size(7).rounded(99).bg(th.accent))
                  .child(div().text_size(11).text_color(th.fg).truncate().child("Aa 01")),
              ),
          )
          .child(
            h_flex()
              .gap(6)
              .flex_wrap()
              .children(
                th.swatches.map((sw, idx) =>
                  div()
                    .id(`sw-${th.id}-${idx}`)
                    .size(22)
                    .rounded(5)
                    .bg(sw.hex)
                    .border(1)
                    .border_color(t.border)
                    .tooltip(`${sw.label}: ${sw.hex}`),
                ),
              ),
          ),
      )
      .when(confirming, (el) =>
        el.child(
          div()
            .text_size(11.5)
            .text_color(t.blocked)
            .child(
              isActive
                ? "Bu tema şu an aktif. Silersen otomatik olarak başka bir temaya geçilecek."
                : `Tema dosyası kalıcı olarak silinecek: ${th.filePath}`,
            ),
        ),
      );
  }

  // --- Oturum Yedeği Sayfası ----------------------------------------------

  renderBackupsPage(t) {
    const creating = this.busyKey === "backup:create";
    return v_flex()
      .size_full()
      .min_h(0)
      .child(
        v_flex()
          .px(20)
          .pt(16)
          .pb(12)
          .gap(10)
          .border_b(1)
          .border_color(t.border)
          .child(
            h_flex()
              .items_center()
              .justify_between()
              .gap(12)
              .child(
                v_flex()
                  .gap(2)
                  .child(div().text_size(16).font_semibold().text_color(t.foreground).child("Oturum ve Sohbet Yedeği"))
                  .child(
                    div()
                      .text_size(12)
                      .text_color(t.dim)
                      .child(`Yedekler ${this.backupRoot} klasöründe saklanır; Herdr'i sıfırdan kursan bile silinmez.`),
                  ),
              )
              .child(this.actionBtn(t, "bk-open-dir", "Klasörü Aç", () => this.openBackupFolder())),
          )
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(
                div()
                  .flex_1()
                  .h(30)
                  .px(10)
                  .flex()
                  .items_center()
                  .rounded(6)
                  .bg(t.canvas)
                  .border(1)
                  .border_color(t.input)
                  .child(Input.new(this.backupNoteInput).h(24).w_full().text_color(t.foreground)),
              )
              .child(
                this.actionBtn(
                  t,
                  "bk-create",
                  creating ? "Yedekleniyor…" : "Yeni Yedek Al",
                  (_e, cx) => this.createSessionBackup(cx),
                  { kind: "primary", icon: "download", disabled: Boolean(this.busyKey) },
                ),
              ),
          ),
      )
      .child(
        div()
          .relative()
          .flex_1()
          .min_h(0)
          .child(
            v_flex()
              .id("sbs-backups-list")
              .size_full()
              .overflow_y_scroll()
              .px(20)
              .py(14)
              .gap(10)
              .when(this.backups.length === 0, (el) =>
                el.child(
                  div()
                    .p(24)
                    .rounded(8)
                    .bg(t.raised)
                    .border(1)
                    .border_color(t.border)
                    .text_size(13)
                    .text_color(t.dim)
                    .child("Henüz alınmış oturum yedeği yok. Yukarıdan tek tıkla ilk yedeğini alabilirsin."),
                ),
              )
              .children(this.backups.map((b) => this.renderBackupCard(t, b))),
          )
          .child(Scrollbar.vertical("sbs-backups-list").mode("always").absolute().inset_0()),
      );
  }

  renderBackupCard(t, b) {
    const confirmRestore = this.confirmRestoreBackup === b.id;
    const confirmDelete = this.confirmDeleteBackup === b.id;
    const isBusy = this.busyKey === `backup:restore:${b.id}` || this.busyKey === `backup:delete:${b.id}`;
    const included = Array.isArray(b.included) ? b.included : [];

    return v_flex()
      .p(12)
      .gap(8)
      .rounded(8)
      .bg(t.raised)
      .border(1)
      .border_color(confirmDelete ? t.blocked : confirmRestore ? t.working : t.border)
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .gap(10)
          .child(
            h_flex()
              .items_center()
              .gap(8)
              .min_w(0)
              .flex_1()
              .child(svg(I("archive")).size(14).text_color(t.accent).flex_none())
              .child(div().text_size(13.5).font_semibold().text_color(t.foreground).truncate().child(b.id))
              .child(div().text_size(11.5).text_color(t.dim).child(b.created_at || ""))
              .when(Boolean(b.size_text), (el) => el.child(this.badge(t, b.size_text, "neutral"))),
          )
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .flex_none()
              .when(!confirmRestore && !confirmDelete, (el) =>
                el
                  .child(
                    this.actionBtn(
                      t,
                      `bk-res-${b.id}`,
                      "Geri Yükle",
                      (_e, cx) => {
                        this.confirmRestoreBackup = b.id;
                        this.confirmDeleteBackup = null;
                        cx.notify();
                      },
                      { icon: "refresh", disabled: Boolean(this.busyKey) },
                    ),
                  )
                  .child(
                    this.actionBtn(
                      t,
                      `bk-del-${b.id}`,
                      "Sil",
                      (_e, cx) => {
                        this.confirmDeleteBackup = b.id;
                        this.confirmRestoreBackup = null;
                        cx.notify();
                      },
                      { kind: "danger", icon: "trash", disabled: Boolean(this.busyKey) },
                    ),
                  ),
              )
              .when(confirmRestore, (el) =>
                el
                  .child(
                    this.actionBtn(t, `bk-res-ok-${b.id}`, isBusy ? "Yükleniyor…" : "Evet, Geri Yükle", (_e, cx) => this.restoreSessionBackup(b, cx), {
                      kind: "primary",
                      disabled: isBusy,
                    }),
                  )
                  .child(
                    this.actionBtn(t, `bk-res-no-${b.id}`, "İptal", (_e, cx) => {
                      this.confirmRestoreBackup = null;
                      cx.notify();
                    }),
                  ),
              )
              .when(confirmDelete, (el) =>
                el
                  .child(
                    this.actionBtn(t, `bk-del-ok-${b.id}`, isBusy ? "Siliniyor…" : "Evet, Sil", (_e, cx) => this.deleteSessionBackup(b, cx), {
                      kind: "danger-solid",
                      disabled: isBusy,
                    }),
                  )
                  .child(
                    this.actionBtn(t, `bk-del-no-${b.id}`, "İptal", (_e, cx) => {
                      this.confirmDeleteBackup = null;
                      cx.notify();
                    }),
                  ),
              ),
          ),
      )
      .when(Boolean(b.note), (el) => el.child(div().text_size(12).text_color(t.muted).child(b.note)))
      .when(included.length > 0, (el) =>
        el.child(h_flex().gap(6).flex_wrap().children(included.map((x) => this.badge(t, x, "ok")))),
      )
      .when(confirmRestore, (el) =>
        el.child(
          div()
            .text_size(11.5)
            .text_color(t.working)
            .child("Önce mevcut durumun güvenlik yedeği alınır, sonra bu yedek geri yazılır. Ardından Herdr'i yeniden başlatman gerekir."),
        ),
      )
      .when(confirmDelete, (el) =>
        el.child(div().text_size(11.5).text_color(t.blocked).child(`Yedek klasörü kalıcı olarak silinecek: ${b.path}`)),
      );
  }

  // --- Mod Ayar Sayfası ---------------------------------------------------

  renderModSettingsPage(t, mod) {
    return v_flex()
      .size_full()
      .min_h(0)
      .child(
        h_flex()
          .px(20)
          .py(16)
          .items_center()
          .justify_between()
          .gap(12)
          .border_b(1)
          .border_color(t.border)
          .child(
            v_flex()
              .gap(2)
              .child(div().text_size(16).font_semibold().text_color(t.foreground).child(`${mod.title} Ayarları`))
              .child(div().text_size(12).text_color(t.dim).child(mod.about || `mods/${mod.name}/mod.json`)),
          )
          .child(
            this.actionBtn(t, `reset-mod-${mod.name}`, "Varsayılana Sıfırla", (_e, cx) => this.resetAllModSettings(mod, cx)),
          ),
      )
      .child(
        div()
          .relative()
          .flex_1()
          .min_h(0)
          .child(
            v_flex()
              .id("sbs-mod-settings")
              .size_full()
              .overflow_y_scroll()
              .px(20)
              .py(14)
              .gap(10)
              .when(Boolean(mod.jsonError), (el) =>
                el.child(div().p(12).rounded(6).bg(t.raised).border(1).border_color(t.blocked).text_size(12.5).text_color(t.blocked).child(mod.jsonError)),
              )
              .children(mod.fields.map((f) => this.renderFieldRow(t, mod, f))),
          )
          .child(Scrollbar.vertical("sbs-mod-settings").mode("always").absolute().inset_0()),
      );
  }

  renderFieldRow(t, mod, field) {
    const id = `${mod.name}:${field.key}`;
    const cur = getPath(mod.manifest?.settings, field.key);
    const val = cur !== undefined ? cur : field.default;
    const err = this.settingErrors[id];

    let control = null;
    if (field.type === "boolean") {
      const checked = Boolean(val);
      control = h_flex()
        .gap(8)
        .items_center()
        .child(
          Checkbox.new(`chk-${id}`)
            .checked(checked)
            .on_click((_e, cx) => this.saveModSetting(mod.name, field, !checked, cx)),
        )
        .child(div().text_size(12.5).text_color(t.muted).child(checked ? "Açık" : "Kapalı"));
    } else if (field.type === "choice" && Array.isArray(field.choices)) {
      control = h_flex()
        .gap(6)
        .flex_wrap()
        .children(
          field.choices.map((ch) =>
            this.pill(t, `ch-${id}-${ch.value}`, ch.label, val === ch.value, (_e, cx) => this.saveModSetting(mod.name, field, ch.value, cx)),
          ),
        );
    } else {
      const box = this.settingInputs[id];
      control = h_flex()
        .gap(8)
        .items_center()
        .when(Boolean(box), (el) =>
          el.child(
            div()
              .w(220)
              .h(30)
              .px(8)
              .flex()
              .items_center()
              .rounded(6)
              .bg(t.canvas)
              .border(1)
              .border_color(err ? t.blocked : t.input)
              .child(Input.new(box.state).h(24).w_full().text_color(t.foreground)),
          ),
        )
        .when(Boolean(field.unit), (el) => el.child(div().text_size(12).text_color(t.dim).child(field.unit)));
    }

    return v_flex()
      .p(12)
      .gap(8)
      .rounded(8)
      .bg(t.raised)
      .border(1)
      .border_color(err ? t.blocked : t.border)
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .gap(16)
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .gap(2)
              .child(div().text_size(13).font_semibold().text_color(t.foreground).child(field.title))
              .when(Boolean(field.description), (el) => el.child(div().text_size(12).text_color(t.dim).child(field.description))),
          )
          .child(div().flex_none().child(control)),
      )
      .when(Boolean(err), (el) => el.child(div().text_size(11.5).text_color(t.blocked).child(err)));
  }

  // --- Ana Render ---------------------------------------------------------

  render() {
    const t = theme();
    const attachedCount = this.mods.filter((m) => m.attached).length;
    const selectedMod = this.mods.find((m) => !m.disabled && m.name === this.section);

    return v_flex()
      .id("sero-better-setting")
      .track_focus(this.handle)
      .on_key_down((e) => {
        if (e.key === "escape") this.close();
      })
      .size_full()
      .bg(t.surface)
      .text_color(t.foreground)
      .rounded(10)
      .overflow_hidden()
      .border(1)
      .border_color(t.border)
      .child(
        // Üst başlık çubuğu
        h_flex()
          .h(50)
          .flex_none()
          .px(16)
          .items_center()
          .justify_between()
          .bg(t.chrome)
          .border_b(1)
          .border_color(t.border)
          .child(
            h_flex()
              .items_center()
              .gap(10)
              .child(svg(I("sliders")).size(16).text_color(t.accent))
              .child(div().text_size(14.5).font_semibold().text_color(t.foreground).child("SeroBetterSetting"))
              .child(
                div()
                  .px(8)
                  .py(2)
                  .rounded(99)
                  .bg(t.canvas)
                  .text_size(11.5)
                  .text_color(t.dim)
                  .child(`${this.mods.length} modül (${attachedCount} bağlı) · ${this.themes.length} tema`),
              ),
          )
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .child(
                this.actionBtn(
                  t,
                  "sbs-refresh",
                  "Yenile",
                  (_e, cx) => {
                    this.notice = null;
                    cx.spawn(async (cx) => {
                      const prevTheme = this.activeThemeName;
                      await this.loadAll();
                      const curLayout = await this.reloadCurrentLayoutUi(prevTheme);
                      this.setNotice("ok", `Arayüz ("${curLayout}") ve listeler yenilendi.`);
                      cx.notify();
                    });
                  },
                  { icon: "refresh", tip: "Uygulama arayüzünü, modülleri ve temaları yenile" },
                ),
              )
              .child(
                div()
                  .id("sbs-close")
                  .size(28)
                  .flex()
                  .items_center()
                  .justify_center()
                  .rounded(6)
                  .cursor_pointer()
                  .text_color(t.dim)
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .tooltip("Kapat (Esc)")
                  .on_click(() => this.close())
                  .child(svg(I("x")).size(15)),
              ),
          ),
      )
      .when(Boolean(this.notice), (el) =>
        el.child(
          h_flex()
            .px(16)
            .py(8)
            .items_center()
            .justify_between()
            .bg(t.canvas)
            .border_b(1)
            .border_color(this.notice.kind === "err" ? t.blocked : t.done)
            .child(
              div()
                .text_size(12)
                .text_color(this.notice.kind === "err" ? t.blocked : t.done)
                .child(this.notice.text),
            )
            .child(
              div()
                .id("sbs-notice-close")
                .px(6)
                .cursor_pointer()
                .text_size(12)
                .text_color(t.dim)
                .hover((s) => s.text_color(t.foreground))
                .on_click((_e, cx) => {
                  this.notice = null;
                  cx.notify();
                })
                .child("×"),
            ),
        ),
      )
      .child(
        h_flex()
          .flex_1()
          .min_h(0)
          .child(this.renderSidebar(t))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .h_full()
              .child(
                this.loading
                  ? h_flex().size_full().items_center().justify_center().text_size(13).text_color(t.dim).child("Yükleniyor…")
                  : this.section === PAGE_THEMES
                    ? this.renderThemesPage(t)
                    : this.section === PAGE_BACKUPS
                      ? this.renderBackupsPage(t)
                      : selectedMod
                        ? this.renderModSettingsPage(t, selectedMod)
                        : this.renderModsPage(t),
              ),
          ),
      );
  }
}
