import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dices, Gem, History, Table2 } from "lucide-react";
import { Panel } from "@/components/grimoire/Panel";
import { Button } from "@/components/ui/button";
import { ItemDetail } from "@/components/grimoire/ContentDetail";
import { useContentEntry, type ItemEntry } from "@/lib/content";
import { cn } from "@/lib/utils";
import { GeneratorView } from "@/components/grimoire/GeneratorView";
import {
  THEMES, type Generator, type ItemTable, type ItemTableRow, type PoolItem, type SpellLite,
} from "@/lib/generators";

export const Route = createFileRoute("/tables")({
  head: () => ({ meta: [{ title: "Tables — Grimoire" }] }),
  validateSearch: (s: Record<string, unknown>) => ({
    table: typeof s.table === "string" ? s.table : undefined,
  }),
  component: TablesPage,
});

type TableRow = { min: number; max: number; text: string; detail?: string };
type RandomTable = {
  id: string;
  name: string;
  die: string;
  group?: string;
  source?: string;
  intro?: string;
  rows: TableRow[];
};
type Roll = { key: number; table: string; value: number; text: string };

const MAGIC_ITEMS_ID = "__magic-items";
const GROUP_ORDER = [
  "Story & Town", "Random Encounters", "Loot & Delerium", "Arcane Anomalies",
  "Contamination", "NPCs & Monsters",
];
const RARITIES = ["Common", "Uncommon", "Rare", "Very Rare", "Legendary"] as const;

const sides = (die: string) => Number(/^d(\d+)$/.exec(die)?.[1] ?? 0);
const rollDie = (n: number) => 1 + Math.floor(Math.random() * n);
const GEN_PREFIX = "gen:";
const rangeLabel = (r: TableRow, die: string) => {
  const fmt = (v: number) => (die === "d100" && v === 100 ? "00" : String(v));
  return r.min === r.max ? fmt(r.min) : `${fmt(r.min)}–${fmt(r.max)}`;
};

function useTables(): RandomTable[] {
  const { data } = useQuery({
    queryKey: ["tables"],
    queryFn: async () => {
      const r = await fetch("/api/tables");
      if (!r.ok) throw new Error("failed to load tables");
      return (await r.json()).tables as RandomTable[];
    },
    staleTime: Infinity,
  });
  return data ?? [];
}

function TablesPage() {
  const tables = useTables();
  const generators = useJson<Generator[]>("generators", "/api/generators", "generators") ?? [];
  const itemTables = useJson<ItemTable[]>("magic-item-tables", "/api/magic-items/tables", "tables") ?? [];
  const pool = useJson<PoolItem[]>("magic-item-pool", "/api/magic-items/pool", "items") ?? [];
  const spells = useJson<SpellLite[]>("spells-pool", "/api/spells/pool", "spells") ?? [];
  const genGroups = useMemo(() => {
    const by = new Map<string, Generator[]>();
    for (const g of generators) by.set(g.group, [...(by.get(g.group) ?? []), g]);
    return [...by.entries()];
  }, [generators]);
  const { table: linked } = Route.useSearch();
  const [selected, setSelected] = useState<string>(() => {
    if (linked) return linked;
    try {
      return localStorage.getItem("grimoire.tables.selected") ?? "";
    } catch {
      return "";
    }
  });
  const [history, setHistory] = useState<Roll[]>([]);

  useEffect(() => {
    if (linked) setSelected(linked);
  }, [linked]);
  useEffect(() => {
    if (tables.length && !selected) setSelected(tables[0].id);
  }, [tables, selected]);
  useEffect(() => {
    try {
      localStorage.setItem("grimoire.tables.selected", selected);
    } catch {
      // storage unavailable — selection just won't persist
    }
  }, [selected]);

  const groups = useMemo(() => {
    const by = new Map<string, RandomTable[]>();
    for (const t of tables) {
      const g = t.group ?? "Other";
      by.set(g, [...(by.get(g) ?? []), t]);
    }
    return [...by.entries()].sort(
      ([a], [b]) => (GROUP_ORDER.indexOf(a) + 1 || 99) - (GROUP_ORDER.indexOf(b) + 1 || 99),
    );
  }, [tables]);

  const record = (table: string, value: number, text: string) =>
    setHistory((h) => [{ key: Date.now() + Math.random(), table, value, text }, ...h].slice(0, 12));

  const table = tables.find((t) => t.id === selected);
  const generator = generators.find((g) => GEN_PREFIX + g.id === selected);

  return (
    <div className="max-w-[1600px] mx-auto px-4 md:px-8 py-6">
      <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)_280px]">
        <nav className="glass-panel no-backdrop p-3 space-y-4 lg:sticky lg:top-20 lg:self-start lg:max-h-[calc(100vh-6rem)] overflow-y-auto">
          {groups.map(([group, list]) => (
            <div key={group}>
              <div className="text-[10px] uppercase tracking-[0.25em] text-gold-soft px-2 mb-1">{group}</div>
              <ul>
                {list.map((t) => (
                  <li key={t.id}>
                    <TableLink active={t.id === selected} onClick={() => setSelected(t.id)} label={t.name} die={t.die} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {genGroups.map(([group, list]) => (
            <div key={group}>
              <div className="text-[10px] uppercase tracking-[0.25em] text-gold-soft px-2 mb-1">{group}</div>
              <ul>
                {list.map((g) => (
                  <li key={g.id}>
                    <TableLink
                      active={selected === GEN_PREFIX + g.id}
                      onClick={() => setSelected(GEN_PREFIX + g.id)}
                      label={g.name}
                      die="roll"
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div>
            <div className="text-[10px] uppercase tracking-[0.25em] text-gold-soft px-2 mb-1">Generators</div>
            <TableLink
              active={selected === MAGIC_ITEMS_ID}
              onClick={() => setSelected(MAGIC_ITEMS_ID)}
              label="Random Magic Item"
              die="by rarity"
            />
          </div>
          {tables.length === 0 && (
            <p className="text-xs text-muted-foreground px-2">
              No tables loaded. Add <code>content/homebrew/tables.json</code> and restart the backend.
            </p>
          )}
        </nav>

        <div className="min-w-0">
          {generator ? (
            <GeneratorView key={generator.id} generator={generator} data={{ tables: itemTables, pool, spells }} />
          ) : selected === MAGIC_ITEMS_ID ? (
            <MagicItemRoller onRoll={(v, text) => record("Random Magic Item", v, text)} />
          ) : table ? (
            <TableView key={table.id} table={table} onRoll={(v, text) => record(table.name, v, text)} />
          ) : null}
        </div>

        <Panel title="Recent rolls" icon={<History className="w-4 h-4" />} className="no-backdrop lg:sticky lg:top-20 lg:self-start">
          {history.length === 0 ? (
            <p className="text-xs text-muted-foreground italic">Rolls this session show up here.</p>
          ) : (
            <ul className="space-y-2">
              {history.map((h) => (
                <li key={h.key} className="text-sm border-b border-border/40 pb-2 last:border-0">
                  <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
                    {h.table} · <span className="text-gold">{h.value}</span>
                  </div>
                  <div className="line-clamp-2">{h.text}</div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

function TableLink({ active, onClick, label, die }: { active: boolean; onClick: () => void; label: string; die: string }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full text-left px-2 py-1.5 rounded-md text-sm flex items-center justify-between gap-2",
        active ? "bg-secondary/60 text-gold" : "text-muted-foreground hover:text-foreground hover:bg-secondary/40",
      )}
    >
      <span className="leading-snug">{label}</span>
      <span className="text-[10px] uppercase tracking-wider shrink-0 opacity-70">{die}</span>
    </button>
  );
}

function TableView({ table, onRoll }: { table: RandomTable; onRoll: (value: number, text: string) => void }) {
  const n = sides(table.die);
  const [result, setResult] = useState<{ value: number; row: TableRow } | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const rowRefs = useRef<(HTMLLIElement | null)[]>([]);

  const roll = () => {
    const value = rollDie(n);
    const idx = table.rows.findIndex((r) => value >= r.min && value <= r.max);
    if (idx < 0) return;
    setResult({ value, row: table.rows[idx] });
    setOpen(idx);
    onRoll(value, table.rows[idx].text);
    rowRefs.current[idx]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  return (
    <Panel
      title={table.name}
      icon={<Table2 className="w-4 h-4" />}
      className="no-backdrop"
      actions={table.source && <span className="text-[10px] uppercase tracking-widest text-muted-foreground">{table.source}</span>}
    >
      {table.intro && <p className="text-sm text-muted-foreground mb-4 whitespace-pre-line">{table.intro}</p>}

      {n > 0 && (
        <div className="flex flex-wrap items-center gap-4 mb-4">
          <Button onClick={roll} className="bg-arcane text-primary-foreground shadow-arcane gap-2 font-semibold tracking-wide">
            <Dices className="w-4 h-4" /> Roll {table.die}
          </Button>
          {result && (
            <div className="flex items-baseline gap-3 min-w-0">
              <span className="font-display text-3xl text-gold tabular-nums">{result.value}</span>
              <span className="text-sm">{result.row.text}</span>
            </div>
          )}
        </div>
      )}

      <ul className="divide-y divide-border/40 border border-border/50 rounded-lg overflow-hidden">
        {table.rows.map((r, i) => {
          const hit = result?.row === r;
          return (
            <li
              key={i}
              ref={(el) => {
                rowRefs.current[i] = el;
              }}
              className={cn(hit ? "bg-arcane/20" : "bg-black/20")}
            >
              <button
                onClick={() => r.detail && setOpen(open === i ? null : i)}
                className={cn("w-full text-left grid grid-cols-[4rem_minmax(0,1fr)] gap-3 px-3 py-2", r.detail && "cursor-pointer hover:bg-secondary/30")}
              >
                <span className={cn("font-display tabular-nums", hit ? "text-gold" : "text-gold-soft")}>
                  {rangeLabel(r, table.die)}
                </span>
                <span className="text-sm">{r.text}</span>
              </button>
              {r.detail && open === i && (
                <p className="px-3 pb-3 pl-[5.5rem] text-sm text-muted-foreground whitespace-pre-line">{r.detail}</p>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

type Rarity = (typeof RARITIES)[number];
type Picked = { name: string; ref: string | null; dice: string };

function useJson<T>(key: string, url: string, field: string) {
  return useQuery({
    queryKey: [key],
    queryFn: async () => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`failed to load ${url}`);
      return (await r.json())[field] as T;
    },
    staleTime: Infinity,
  }).data;
}

function MagicItemRoller({ onRoll }: { onRoll: (value: number, text: string) => void }) {
  const tables = useJson<ItemTable[]>("magic-item-tables", "/api/magic-items/tables", "tables") ?? [];
  const pool = useJson<PoolItem[]>("magic-item-pool", "/api/magic-items/pool", "items") ?? [];
  const [mode, setMode] = useState<"dmg" | "setting">("dmg");
  const [rarity, setRarity] = useState<Rarity>("Uncommon");
  const [hit, setHit] = useState<ItemTableRow | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);

  const settingPool = useMemo(
    () => pool.filter((e) => e.book === "Dungeons of Drakkenheim" && e.rarity === rarity),
    [pool, rarity],
  );
  const dmgCount = useMemo(
    () => new Set(tables.filter((t) => t.rarity === rarity).flatMap((t) => t.rows.map((r) => r.item))).size,
    [tables, rarity],
  );
  const rarityTables = THEMES.map((th) => tables.find((t) => t.theme === th && t.rarity === rarity)).filter(
    (t): t is ItemTable => !!t,
  );
  const item = useContentEntry<ItemEntry>("item", picked?.ref ?? null);

  const rollDmg = () => {
    const d4 = rollDie(4);
    const th = THEMES[d4 - 1];
    const t = tables.find((x) => x.theme === th && x.rarity === rarity);
    if (!t) return;
    const d100 = rollDie(100);
    const row = t.rows.find((r) => d100 >= r.min && d100 <= r.max);
    if (!row) return;
    setHit(row);
    setPicked({ name: row.item, ref: row.ref, dice: `d4 ${d4} → ${th} · d100 ${d100}` });
    onRoll(d100, `${row.item} (${th}, ${rarity})`);
  };

  const rollSetting = () => {
    if (settingPool.length === 0) return;
    const v = rollDie(settingPool.length);
    const e = settingPool[v - 1];
    setHit(null);
    setPicked({ name: e.name, ref: e.id, dice: `d${settingPool.length} ${v}` });
    onRoll(v, e.name);
  };

  const canRoll = mode === "dmg" ? tables.length > 0 : settingPool.length > 0;

  return (
    <Panel title="Random Magic Item" icon={<Gem className="w-4 h-4" />} className="no-backdrop">
      <div className="flex flex-wrap gap-1.5 mb-3">
        <Chip active={mode === "dmg"} onClick={() => setMode("dmg")}>DMG tables</Chip>
        <Chip active={mode === "setting"} onClick={() => setMode("setting")}>Drakkenheim items</Chip>
      </div>
      <p className="text-sm text-muted-foreground mb-4">
        {mode === "dmg"
          ? "The 2024 DMG's d100 tables: a d4 picks the theme (Arcana, Armaments, Implements, Relics), then a d100 on that theme's table for the rarity."
          : "Picks uniformly from the Drakkenheim magic items of this rarity (they aren't on the DMG tables)."}
      </p>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {RARITIES.map((r) => (
          <Chip key={r} active={rarity === r} onClick={() => setRarity(r)}>{r}</Chip>
        ))}
      </div>
      <div className="text-xs text-muted-foreground mb-4">
        {mode === "dmg" ? dmgCount : settingPool.length} items
      </div>
      {mode === "dmg" && tables.length === 0 && (
        <p className="text-xs text-muted-foreground mb-4">
          No DMG tables loaded. Add <code>content/non-srd/magic-item-tables.json</code> and restart the backend.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-4 mb-4">
        <Button
          onClick={mode === "dmg" ? rollDmg : rollSetting}
          disabled={!canRoll}
          className="bg-arcane text-primary-foreground shadow-arcane gap-2 font-semibold tracking-wide"
        >
          <Dices className="w-4 h-4" /> Roll item
        </Button>
        {picked && <span className="text-xs uppercase tracking-widest text-muted-foreground">{picked.dice}</span>}
      </div>
      {picked && (
        <div className="rounded-lg border border-border/50 bg-black/20 p-3 mb-4">
          <div className="font-display text-lg text-gold mb-2">{picked.name}</div>
          {item ? (
            <ItemDetail item={item} />
          ) : (
            !picked.ref && <p className="text-sm text-muted-foreground italic">No description loaded for this item.</p>
          )}
        </div>
      )}
      {mode === "dmg" &&
        rarityTables.map((table) => (
          <div key={table.theme} className="mb-4">
            <div className="text-[10px] uppercase tracking-[0.25em] text-gold-soft mb-2">
              {table.theme} — {table.rarity} <span className="normal-case tracking-normal text-muted-foreground">· d4 {THEMES.indexOf(table.theme as (typeof THEMES)[number]) + 1}</span>
            </div>
            <ul className="divide-y divide-border/40 border border-border/50 rounded-lg overflow-hidden">
              {table.rows.map((r) => (
                <li key={r.min}>
                  <button
                    onClick={() => { setHit(r); setPicked({ name: r.item, ref: r.ref, dice: "picked" }); }}
                    className={cn(
                      "w-full text-left grid grid-cols-[4rem_minmax(0,1fr)] gap-3 px-3 py-1.5 hover:bg-secondary/30",
                      hit === r ? "bg-arcane/20" : "bg-black/20",
                    )}
                  >
                    <span className={cn("font-display tabular-nums", hit === r ? "text-gold" : "text-gold-soft")}>
                      {rangeLabel({ min: r.min, max: r.max, text: "" }, "d100")}
                    </span>
                    <span className="text-sm">{r.item}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      {mode === "setting" && (
        <ul className="divide-y divide-border/40 border border-border/50 rounded-lg overflow-hidden">
          {settingPool.map((e, i) => (
            <li key={e.id + e.name}>
              <button
                onClick={() => setPicked({ name: e.name, ref: e.id, dice: "picked" })}
                className={cn(
                  "w-full text-left grid grid-cols-[4rem_minmax(0,1fr)] gap-3 px-3 py-1.5 hover:bg-secondary/30",
                  picked?.ref === e.id ? "bg-arcane/20" : "bg-black/20",
                )}
              >
                <span className={cn("font-display tabular-nums", picked?.ref === e.id ? "text-gold" : "text-gold-soft")}>{i + 1}</span>
                <span className="text-sm">{e.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "px-2.5 py-1 rounded-full text-xs border",
        active ? "border-primary/60 bg-primary/15 text-gold" : "border-border/60 text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
