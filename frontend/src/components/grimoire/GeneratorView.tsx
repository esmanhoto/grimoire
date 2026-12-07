import { useEffect, useState } from "react";
import { Dices, RotateCcw, Store } from "lucide-react";
import { Panel } from "@/components/grimoire/Panel";
import { Button } from "@/components/ui/button";
import { ContentSheet } from "@/components/grimoire/ContentDetail";
import type { ContentKind } from "@/lib/content";
import { formatGp, rollLine, type GenData, type Generator, type RolledEntry, type RolledLine } from "@/lib/generators";
import { cn } from "@/lib/utils";

type Saved = { rolledAt: string; lines: (RolledLine | null)[]; enabled: boolean[] };

const storageKey = (id: string) => `grimoire.generator.${id}`;

function load(g: Generator): Saved | null {
  try {
    const raw = localStorage.getItem(storageKey(g.id));
    const saved = raw ? (JSON.parse(raw) as Saved) : null;
    return saved && saved.lines.length === g.lines.length ? saved : null;
  } catch {
    return null;
  }
}

function group(entries: RolledEntry[]) {
  const out: { entry: RolledEntry; qty: number }[] = [];
  for (const e of entries) {
    const same = out.find((o) => o.entry.name === e.name && o.entry.price === e.price);
    if (same) same.qty += 1;
    else out.push({ entry: e, qty: 1 });
  }
  return out;
}

export function GeneratorView({ generator: g, data }: { generator: Generator; data: GenData }) {
  const [saved, setSaved] = useState<Saved | null>(() => load(g));
  const [open, setOpen] = useState<{ kind: ContentKind; id: string; name: string } | null>(null);
  const enabled = g.lines.map((l, i) => !l.optional || (saved?.enabled[i] ?? false));

  useEffect(() => {
    try {
      if (saved) localStorage.setItem(storageKey(g.id), JSON.stringify(saved));
    } catch {
      // storage unavailable: the roll just won't survive a reload
    }
  }, [g.id, saved]);

  const stamp = () => new Date().toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const rollAll = () =>
    setSaved({ rolledAt: stamp(), enabled, lines: g.lines.map((l, i) => (enabled[i] ? rollLine(l, data) : null)) });
  const rollOne = (i: number, on = enabled[i]) => {
    const lines = saved?.lines ?? g.lines.map(() => null);
    const nextEnabled = enabled.map((e, j) => (j === i ? on : e));
    setSaved({
      rolledAt: stamp(),
      enabled: nextEnabled,
      lines: lines.map((r, j) => (j === i ? (on ? rollLine(g.lines[j], data) : null) : r)),
    });
  };

  const total = (saved?.lines ?? []).flatMap((l) => l?.entries ?? []).reduce((sum, e) => sum + (e.price ?? 0), 0);

  return (
    <Panel
      title={g.name}
      icon={<Store className="w-4 h-4" />}
      className="no-backdrop"
      actions={g.source && <span className="text-[10px] uppercase tracking-widest text-muted-foreground">{g.source}</span>}
    >
      {g.notes && <p className="text-sm text-muted-foreground mb-4">{g.notes}</p>}
      <div className="flex flex-wrap items-center gap-4 mb-4">
        <Button onClick={rollAll} className="bg-arcane text-primary-foreground shadow-arcane gap-2 font-semibold tracking-wide">
          <Dices className="w-4 h-4" /> {saved ? "Reroll everything" : "Roll"}
        </Button>
        {saved && (
          <span className="text-xs text-muted-foreground">
            Rolled {saved.rolledAt}
            {total > 0 && <> · total {formatGp(total)}</>}
          </span>
        )}
      </div>

      <ul className="space-y-3">
        {g.lines.map((line, i) => {
          const rolled = saved?.lines[i];
          return (
            <li key={i} className={cn("rounded-lg border border-border/50 bg-black/20 p-3", !enabled[i] && "opacity-60")}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium">{line.label}</div>
                  <div className="text-xs text-muted-foreground">
                    {line.count}
                    {line.price && <> · {/^\d+$/.test(line.price) ? formatGp(Number(line.price)) : `${line.price.replace("*", " × ")} gp`} each</>}
                    {rolled && <> · rolled <span className="text-gold tabular-nums">{rolled.count}</span></>}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {line.optional && (
                    <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                      <input type="checkbox" checked={enabled[i]} onChange={(e) => rollOne(i, e.target.checked)} />
                      Include
                    </label>
                  )}
                  {enabled[i] && (
                    <Button size="sm" variant="ghost" className="h-7 gap-1 text-muted-foreground" onClick={() => rollOne(i)} title="Reroll this line">
                      <RotateCcw className="w-3.5 h-3.5" /> Reroll
                    </Button>
                  )}
                </div>
              </div>
              {rolled && rolled.entries.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {group(rolled.entries).map(({ entry, qty }, k) => (
                    <li key={k} className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0">
                        {qty > 1 && <span className="text-gold tabular-nums mr-1">{qty} ×</span>}
                        {entry.ref ? (
                          <button
                            className="text-left hover:text-gold underline decoration-dotted underline-offset-4"
                            onClick={() => setOpen({ kind: entry.kind, id: entry.ref!, name: entry.name })}
                          >
                            {entry.name}
                          </button>
                        ) : (
                          entry.name
                        )}
                        {entry.note && <span className="text-xs text-muted-foreground ml-2">{entry.note}</span>}
                      </span>
                      {entry.price != null && (
                        <span className="text-xs text-gold-soft tabular-nums shrink-0">
                          {formatGp(entry.price)}{qty > 1 && " each"}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {rolled && rolled.entries.length === 0 && <p className="mt-2 text-sm text-muted-foreground italic">None this time.</p>}
            </li>
          );
        })}
      </ul>
      <ContentSheet target={open} onClose={() => setOpen(null)} />
    </Panel>
  );
}
