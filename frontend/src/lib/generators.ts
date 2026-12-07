export type ItemTableRow = { min: number; max: number; item: string; ref: string | null };
export type ItemTable = { theme: string; rarity: string; die: string; rows: ItemTableRow[] };
export type PoolItem = { id: string; name: string; rarity: string; itemType: string; source: string; book: string };
export type SpellLite = { id: string; name: string; level: number; classes: string[] };

export type GenLine = {
  label: string;
  count: string;
  price?: string;
  optional?: boolean;
  item?: string;
  ref?: string;
  scroll?: { levels?: number[]; rarity?: string; class?: string };
  random?: { rarity?: string; types?: ("scroll" | "potion")[] };
  healingShare?: number;
};
export type Generator = { id: string; name: string; group: string; source?: string; notes?: string; lines: GenLine[] };

export type RolledEntry = { name: string; kind: "item" | "spell"; ref: string | null; price: number | null; note?: string };
export type RolledLine = { count: number; countText: string; entries: RolledEntry[] };
export type GenData = { tables: ItemTable[]; pool: PoolItem[]; spells: SpellLite[] };

export const THEMES = ["Arcana", "Armaments", "Implements", "Relics"] as const;
export const SCROLL_LEVELS: Record<string, number[]> = {
  Common: [0, 1],
  Uncommon: [2, 3],
  Rare: [4, 5],
  "Very Rare": [6, 7, 8],
  Legendary: [9],
};

export const rollDie = (n: number) => 1 + Math.floor(Math.random() * n);
const pick = <T,>(list: T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

/** "2d6", "3d6*100", "1d4+1", "10000" */
export function rollExpr(expr: string): { total: number; text: string } {
  const m = /^\s*(?:(\d*)d(\d+))?\s*([+-]\s*\d+)?\s*(?:[*x×]\s*(\d+))?\s*$/i.exec(expr);
  if (!m || (!m[2] && !m[3] && !/^\s*\d+\s*$/.test(expr))) {
    const n = Number(expr);
    return { total: Number.isFinite(n) ? n : 0, text: expr };
  }
  if (!m[2]) return { total: Number(expr), text: expr.trim() };
  const dice = Array.from({ length: Number(m[1] || 1) }, () => rollDie(Number(m[2])));
  const sum = dice.reduce((a, b) => a + b, 0) + Number((m[3] ?? "0").replace(/\s/g, ""));
  const total = sum * Number(m[4] ?? 1);
  return { total, text: `${expr.trim()} → ${total}` };
}

function scrollEntry(levels: number[], cls: string | undefined, data: GenData, price: number | null): RolledEntry {
  const spell = pick(data.spells.filter((s) => levels.includes(s.level) && (!cls || s.classes.includes(cls))));
  if (!spell) return { name: "Spell Scroll (no matching spell loaded)", kind: "item", ref: null, price };
  const lvl = spell.level === 0 ? "cantrip" : `level ${spell.level}`;
  return { name: `Spell Scroll: ${spell.name}`, kind: "spell", ref: spell.id, price, note: lvl };
}

function tableEntry(rarity: string, data: GenData, price: number | null): RolledEntry {
  const d4 = rollDie(4);
  const table = data.tables.find((t) => t.theme === THEMES[d4 - 1] && t.rarity === rarity);
  const d100 = rollDie(100);
  const row = table?.rows.find((r) => d100 >= r.min && d100 <= r.max);
  if (!row) return { name: `${rarity} magic item (no table loaded)`, kind: "item", ref: null, price };
  return { name: row.item, kind: "item", ref: row.ref, price, note: `${THEMES[d4 - 1]} · d100 ${d100}` };
}

function potionEntry(rarity: string | undefined, data: GenData, price: number | null): RolledEntry {
  const p = pick(data.pool.filter((i) => i.itemType.startsWith("Potion") && (!rarity || i.rarity === rarity)));
  return p
    ? { name: p.name, kind: "item", ref: p.id, price, note: p.rarity }
    : { name: "Potion (none loaded)", kind: "item", ref: null, price };
}

export function rollLine(line: GenLine, data: GenData): RolledLine {
  const count = rollExpr(line.count);
  const n = Math.max(0, count.total);
  const healing = Math.round(n * (line.healingShare ?? 0));
  const entries: RolledEntry[] = [];
  for (let i = 0; i < n; i++) {
    const price = line.price ? rollExpr(line.price).total : null;
    if (i < healing) {
      entries.push({ name: "Potion of Healing", kind: "item", ref: "item-potions-of-healing", price });
    } else if (line.item) {
      entries.push({ name: line.item, kind: "item", ref: line.ref ?? null, price });
    } else if (line.scroll) {
      const levels = line.scroll.levels ?? SCROLL_LEVELS[line.scroll.rarity ?? "Common"] ?? [1];
      entries.push(scrollEntry(levels, line.scroll.class, data, price));
    } else if (line.random) {
      const type = line.random.types ? pick(line.random.types) : undefined;
      if (type === "scroll") entries.push(scrollEntry(SCROLL_LEVELS[line.random.rarity ?? "Common"], undefined, data, price));
      else if (type === "potion") entries.push(potionEntry(line.random.rarity, data, price));
      else entries.push(tableEntry(line.random.rarity ?? "Uncommon", data, price));
    }
  }
  return { count: n, countText: count.text, entries };
}

export const formatGp = (n: number) => `${n.toLocaleString("en-US")} gp`;
