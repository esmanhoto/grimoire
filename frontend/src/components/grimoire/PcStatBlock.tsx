import { useState } from "react";
import { BookUser } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ABILITY_NAMES, findEntry } from "@/components/grimoire/CharacterSheet";
import { ContentSheet } from "@/components/grimoire/ContentDetail";
import { useContentIndex, type ContentKind } from "@/lib/content";
import { normalizeFeatures, type Character } from "@/lib/campaign";
import type { Combatant } from "@/lib/combat-store";
import { cn } from "@/lib/utils";

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;
const mod = (v: number) => Math.floor((v - 10) / 2);
const fmt = (v: number) => (v >= 0 ? `+${v}` : `−${-v}`);

export function PcStatBlock({ pc, combatant, onOpenSheet }: {
  pc: Character;
  combatant?: Combatant;
  onOpenSheet: () => void;
}) {
  const pb = 2 + Math.floor((pc.level - 1) / 4);
  const saveProficient = new Set(pc.saves.map((s) => ABILITY_NAMES[s]));
  const hp = combatant ?? { hp: pc.hp, maxHp: pc.maxHp, tempHp: pc.tempHp ?? 0, ac: pc.ac };
  const spellLevels = [...new Set(pc.spells.map((s) => s.level))].sort((a, b) => a - b);
  const features = normalizeFeatures(pc.features);
  const index = useContentIndex();
  const [open, setOpen] = useState<{ kind: ContentKind; id: string; name: string } | null>(null);
  const lookup = (name: string, kinds: ContentKind[]) => {
    const e = findEntry(index, name, kinds);
    return e ? () => setOpen({ kind: e.kind, id: e.id, name: e.name }) : undefined;
  };

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-display text-xl text-gold">{pc.name}</div>
          <p className="text-sm italic text-muted-foreground">
            {pc.race} · {pc.class} {pc.level}{pc.player && ` · played by ${pc.player}`}
          </p>
        </div>
        <Button size="sm" variant="outline" className="h-7 gap-1.5 border-primary/40 shrink-0" onClick={onOpenSheet}>
          <BookUser className="w-3.5 h-3.5" /> Full sheet
        </Button>
      </div>

      <div className="grid grid-cols-4 gap-2 text-center">
        <Tile label="AC" value={hp.ac} />
        <Tile label="HP" value={`${hp.hp}/${hp.maxHp}${hp.tempHp ? ` +${hp.tempHp}` : ""}`} highlight />
        <Tile label="Init" value={fmt(pc.initiativeBonus)} />
        <Tile label="Speed" value={pc.speed} />
      </div>

      {combatant && (combatant.effects.length > 0 || combatant.concentrating) && (
        <div className="flex flex-wrap gap-1.5">
          {combatant.concentrating && (
            <span className="text-xs px-2 py-0.5 rounded-full border border-primary/50 text-gold">
              Concentrating: {combatant.concentrating.spell}
            </span>
          )}
          {combatant.effects.map((e) => (
            <span key={e.id} className="text-xs px-2 py-0.5 rounded-full border border-border/60 text-muted-foreground">
              {e.label}{e.durationType === "rounds" ? ` (${e.rounds})` : ""}
            </span>
          ))}
        </div>
      )}

      <div className="grid grid-cols-6 gap-1 text-center rounded-lg bg-black/30 border border-border/40 p-2">
        {ABILITIES.map((a) => {
          const m = mod(pc.abilities[a]);
          const prof = saveProficient.has(a);
          return (
            <div key={a}>
              <div className="text-[9px] uppercase tracking-widest text-gold-soft">{a}</div>
              <div className="font-display text-sm">{pc.abilities[a]}</div>
              <div className="text-[10px] text-muted-foreground tabular-nums">
                {fmt(m)} / <span className={cn(prof && "text-gold")}>{fmt(prof ? m + pb : m)}</span>
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-[10px] text-muted-foreground -mt-1">Modifier / save · gold = proficient save · PB {fmt(pb)}</p>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>Passive Perception <span className="text-foreground">{pc.passivePerception}</span></span>
        <span>Passive Insight <span className="text-foreground">{pc.passiveInsight}</span></span>
      </div>

      {pc.skills.length > 0 && (
        <Section title="Skills">
          <div className="flex flex-wrap gap-1.5">
            {pc.skills.map((s) => (
              <span key={s.name} className="text-xs px-2 py-0.5 rounded-full bg-black/30 border border-border/50">
                {s.name} <span className="text-gold tabular-nums">{fmt(s.mod)}</span>
              </span>
            ))}
          </div>
        </Section>
      )}

      {spellLevels.length > 0 && (
        <Section title="Spells">
          <div className="space-y-2">
            {spellLevels.map((lvl) => (
              <div key={lvl}>
                <div className="text-[11px] text-muted-foreground mb-1">{lvl === 0 ? "Cantrips" : `Level ${lvl}`}</div>
                <div className="flex flex-wrap gap-1.5">
                  {pc.spells.filter((s) => s.level === lvl).map((s) => (
                    <LinkChip key={s.name} label={s.name} onClick={lookup(s.name, ["spell"])} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}

      {features.length > 0 && (
        <Section title="Features">
          <div className="flex flex-wrap gap-1.5">
            {features.map((f) => (
              <LinkChip key={f.name} label={f.name} onClick={lookup(f.name, ["feature", "rule"])} muted />
            ))}
          </div>
        </Section>
      )}
      <ContentSheet target={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function LinkChip({ label, onClick, muted }: { label: string; onClick?: () => void; muted?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      className={cn(
        "text-xs px-2 py-0.5 rounded-full border bg-black/30",
        onClick
          ? cn("border-primary/40 hover:border-[var(--gold)]/70 hover:text-gold", muted ? "text-muted-foreground" : "text-foreground")
          : "border-border/40 text-muted-foreground cursor-default",
      )}
    >
      {label}
    </button>
  );
}

function Tile({ label, value, highlight }: { label: string; value: React.ReactNode; highlight?: boolean }) {
  return (
    <div className="ornate-frame py-2">
      <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className={cn("font-display text-lg", highlight ? "text-gold" : "text-foreground")}>{value}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-[0.25em] text-gold-soft mb-1.5 border-b border-border/40 pb-1">{title}</div>
      {children}
    </div>
  );
}
