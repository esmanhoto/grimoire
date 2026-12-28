import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Panel } from "@/components/grimoire/Panel";
import { PartyPanel } from "@/components/grimoire/PartyPanel";
import { SearchPanel } from "@/components/grimoire/SearchPanel";
import { CombatTracker } from "@/components/grimoire/CombatTracker";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Compass, Swords, Landmark, Users, ScrollText, StickyNote, MapPin, Eye, Skull, Sparkles, Shield, Heart } from "lucide-react";
import { useDmCombat, startCombatWithParty, sortCombatants } from "@/lib/combat-store";
import {
  useCampaignIndex, useCampaignMutations, useParty, portraitUrl, entitySubline, type CampaignEntity,
} from "@/lib/campaign";
import { EntitySheet } from "@/components/grimoire/EntitySheet";
import { CharacterForm } from "@/components/grimoire/CharacterForm";
import { useActiveSession, useSessionMutations } from "@/lib/session";
import { Link } from "@tanstack/react-router";
import { useContentEntry, useContentIndex, type MonsterEntry } from "@/lib/content";
import { MonsterDetail } from "@/components/grimoire/ContentDetail";
import { PcStatBlock } from "@/components/grimoire/PcStatBlock";
import { PlaybookPanel } from "@/components/grimoire/PlaybookPanel";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  component: Dashboard,
});

type Mode = "exploration" | "combat";

function Dashboard() {
  const [mode, setMode] = useState<Mode>("exploration");
  const [playerView, setPlayerView] = useState<"dm" | "players">("dm");
  const combat = useDmCombat();
  const party = useParty();
  const session = useActiveSession();
  const [openId, setOpenId] = useState<string | null>(null);
  const [pcForm, setPcForm] = useState<CampaignEntity | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  return (
    <div className="max-w-[1600px] mx-auto px-4 md:px-8 py-6 space-y-6">
      <PageHeader
        title="Session Board"
        subtitle={session ? `Armed: ${session.name}` : "No session armed — prep one to fill this board"}
        right={
          <div className="flex items-center gap-2">
            <SegmentedMode mode={mode} onChange={setMode} />
            {mode === "exploration" && (
              <Button
                onClick={() => {
                  if (!combat.active) startCombatWithParty(party);
                  setMode("combat");
                }}
                className="bg-arcane text-primary-foreground shadow-arcane gap-2 font-semibold tracking-wide"
              >
                <Swords className="w-4 h-4" /> {combat.active ? "Resume Combat" : "Start Combat"}
              </Button>
            )}
          </div>
        }
      />

      <SearchPanel onOpenEntity={setOpenId} />

      <PartyPanel />

      {mode === "exploration" && session?.playbook ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <PlaybookPanel
            name={session.playbook}
            onOpen={setOpenId}
            className="lg:col-span-2 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)]"
          />
          <div className="space-y-6">
            <ActiveSessionPanel onOpen={setOpenId} />
            <SecretsPanel />
            <QuickNotesPanel />
            <PlotlinePanel onOpen={setOpenId} />
          </div>
        </div>
      ) : mode === "exploration" ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <ActiveSessionPanel onOpen={setOpenId} />
          <SecretsPanel />
          <QuickNotesPanel />
          <PlotlinePanel onOpen={setOpenId} />
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_1fr] gap-6">
          <div className="space-y-6">
            <CombatTracker
              view={playerView}
              onViewChange={setPlayerView}
              onEnded={() => setMode("exploration")}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />
            <QuickNotesPanel />
          </div>
          <div className="space-y-6">
            <StatBlockPanel selectedId={selectedId} onSelect={setSelectedId} onOpenEntity={setOpenId} />
            <SessionNpcsPanel onOpen={setOpenId} />
          </div>
        </div>
      )}

      <EntitySheet
        id={pcForm ? null : openId}
        onClose={() => setOpenId(null)}
        onNavigate={setOpenId}
        onEditPc={setPcForm}
      />
      <CharacterForm entity={pcForm} open={!!pcForm} onClose={() => setPcForm(null)} />
    </div>
  );
}

function PageHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-gold-soft">
          <div className="w-8 h-px bg-gold-gradient" />
          Grimoire
        </div>
        <h1 className="font-display text-3xl md:text-4xl text-gold tracking-wider truncate">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground mt-0.5">{subtitle}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

function SegmentedMode({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  return (
    <div className="inline-flex ornate-frame overflow-hidden">
      {(["exploration", "combat"] as const).map((m) => {
        const active = mode === m;
        const Icon = m === "exploration" ? Compass : Swords;
        return (
          <button
            key={m}
            onClick={() => onChange(m)}
            className={cn(
              "px-4 py-2 text-sm font-medium tracking-wide flex items-center gap-2 transition capitalize",
              active ? "bg-gold-gradient text-primary-foreground" : "text-muted-foreground hover:text-gold",
            )}
          >
            <Icon className="w-4 h-4" /> {m}
          </button>
        );
      })}
    </div>
  );
}

function MiniStat({ label, value, highlight }: { label: string; value: React.ReactNode; highlight?: boolean }) {
  return (
    <div className="ornate-frame py-2">
      <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className={cn("font-display text-lg", highlight ? "text-gold" : "text-foreground")}>{value}</div>
    </div>
  );
}

function ActiveSessionPanel({ onOpen }: { onOpen: (id: string) => void }) {
  const session = useActiveSession();
  const index = useCampaignIndex();
  const { update } = useCampaignMutations();

  if (!session) {
    return (
      <Panel title="This Session" icon={<ScrollText className="w-4 h-4" />} accent="emerald">
        <p className="text-sm text-muted-foreground italic py-6 text-center">
          No session armed.{" "}
          <Link to="/prep" className="text-gold underline underline-offset-4">Prep one</Link>{" "}
          and it appears here — NPCs, locations, scenes, secrets.
        </p>
      </Panel>
    );
  }

  const openEntity = (name: string, type: "npc" | "location") => {
    const match = index.find((e) => e.type === type && e.name.toLowerCase() === name.toLowerCase());
    if (match) onOpen(match.id);
  };
  const toggleScene = (id: string) =>
    update.mutate({
      id: session.id,
      fields: { scenes: session.scenes.map((s) => (s.id === id ? { ...s, done: !s.done } : s)) },
    });

  return (
    <Panel title="This Session" icon={<ScrollText className="w-4 h-4" />} accent="emerald">
      <div className="space-y-4 text-sm">
        {session.strongStart && (
          <div className="px-3 py-2 rounded bg-arcane/15 border border-primary/30 text-sm">
            <span className="text-[10px] uppercase tracking-[0.25em] text-gold-soft block mb-0.5">Strong Start</span>
            {session.strongStart}
          </div>
        )}
        <ListBlock icon={<Users className="w-3.5 h-3.5" />} label="NPCs on stage">
          {[...session.npcs].sort((a, b) => a.localeCompare(b)).map((n) => (
            <ItemRow key={n} title={n} onClick={() => openEntity(n, "npc")} />
          ))}
        </ListBlock>
        <ListBlock icon={<MapPin className="w-3.5 h-3.5" />} label="Locations">
          {session.locations.map((l) => (
            <ItemRow key={l} title={l} onClick={() => openEntity(l, "location")} />
          ))}
        </ListBlock>
        <ListBlock icon={<Sparkles className="w-3.5 h-3.5" />} label="Scenes">
          {session.scenes.map((s) => (
            <li key={s.id}>
              <label className="flex items-start gap-2 px-3 py-1.5 rounded bg-black/20 hover:bg-black/40 border border-transparent hover:border-primary/30 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!s.done}
                  onChange={() => toggleScene(s.id)}
                  className="mt-1 accent-[var(--emerald-arcane)]"
                />
                <span className={cn("text-sm", s.done && "line-through text-muted-foreground")}>{s.text}</span>
              </label>
            </li>
          ))}
        </ListBlock>
      </div>
    </Panel>
  );
}

function ListBlock({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-1.5">
        <span className="text-gold-soft">{icon}</span>
        <span className="text-[10px] uppercase tracking-[0.25em] text-gold-soft">{label}</span>
        <div className="rune-divider flex-1" />
      </div>
      <ul className="space-y-1">{children}</ul>
    </div>
  );
}

function ItemRow({ title, sub, onClick }: { title: string; sub?: string; onClick?: () => void }) {
  return (
    <li>
      <button
        onClick={onClick}
        className="w-full text-left px-3 py-1.5 rounded bg-black/20 hover:bg-black/40 border border-transparent hover:border-primary/30 cursor-pointer"
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-medium">{title}</span>
          {sub && <span className="text-[11px] text-muted-foreground truncate max-w-[60%] text-right">{sub}</span>}
        </div>
      </button>
    </li>
  );
}

function SecretsPanel() {
  const session = useActiveSession();
  const { update } = useCampaignMutations();
  const secrets = session?.secrets ?? [];
  const revealed = secrets.filter((s) => s.revealed).length;
  const toggle = (id: string) => {
    if (!session) return;
    update.mutate({
      id: session.id,
      fields: { secrets: secrets.map((s) => (s.id === id ? { ...s, revealed: !s.revealed } : s)) },
    });
  };
  return (
    <Panel
      title="Secrets & Clues"
      icon={<Eye className="w-4 h-4" />}
      accent="purple"
      actions={<span className="text-[11px] text-muted-foreground tabular-nums">{revealed}/{secrets.length}</span>}
    >
      {secrets.length === 0 && (
        <p className="text-sm text-muted-foreground italic py-4 text-center">
          Secrets from the armed session appear here.
        </p>
      )}
      <ul className="space-y-1.5">
        {secrets.map((s) => (
          <li key={s.id}>
            <label className="flex items-start gap-2 px-3 py-2 rounded bg-black/20 hover:bg-black/40 border border-transparent hover:border-primary/30 cursor-pointer">
              <input
                type="checkbox"
                checked={!!s.revealed}
                onChange={() => toggle(s.id)}
                className="mt-1 accent-[var(--purple-arcane)]"
              />
              <span className={cn("text-sm", s.revealed && "line-through text-muted-foreground")}>{s.text}</span>
            </label>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function QuickNotesPanel() {
  const session = useActiveSession();
  const { addNote } = useSessionMutations();
  const [v, setV] = useState("");
  const notes = [...(session?.notes ?? [])].reverse();
  const submit = () => {
    if (v.trim() && session) {
      addNote.mutate(v.trim());
      setV("");
    }
  };
  return (
    <Panel title="Quick Notes" icon={<StickyNote className="w-4 h-4" />}>
      <div className="flex gap-2">
        <input
          value={v}
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder={session ? "One-line note… (Enter to save)" : "Arm a session to take notes"}
          disabled={!session}
          className="flex-1 h-10 px-3 rounded-md bg-black/30 border border-border/60 focus:border-primary/60 focus:outline-none text-sm disabled:opacity-50"
        />
        <Button
          size="sm"
          onClick={submit}
          disabled={!session || addNote.isPending}
          className="bg-gold-gradient text-primary-foreground"
        >
          Add
        </Button>
      </div>
      <ul className="mt-3 space-y-1.5 max-h-56 overflow-y-auto pr-1">
        {notes.map((n, i) => (
          <li key={`${n.time}-${i}`} className="text-sm flex gap-2 px-3 py-1.5 rounded bg-black/20 border border-border/40">
            <span className="text-[10px] font-mono text-gold-soft mt-0.5 tabular-nums">{n.time}</span>
            <span>{n.text}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Derived plotline: the latest session recaps (past), the armed session
 * (now), and its "looming" prep field (what's coming). No hand-tending. */
function PlotlinePanel({ onOpen }: { onOpen: (id: string) => void }) {
  const entities = useCampaignIndex();
  const session = useActiveSession();

  const recaps = entities
    .filter((e) => e.type === "recap")
    .sort((a, b) => {
      const an = Number(a.fields.session ?? 0);
      const bn = Number(b.fields.session ?? 0);
      if (an !== bn) return an - bn;
      return String(a.fields.date ?? "").localeCompare(String(b.fields.date ?? ""));
    })
    .slice(-3);

  type Beat = { label: string; text: string; kind: "past" | "now" | "future"; id?: string };
  const beats: Beat[] = [
    ...recaps.map((r): Beat => ({ label: r.name, text: r.excerpt, kind: "past", id: r.id })),
    ...(session
      ? [{ label: "Now", text: session.strongStart || session.name, kind: "now" as const }]
      : []),
    ...(session?.looming
      ? [{ label: "Looming", text: session.looming, kind: "future" as const }]
      : []),
  ];

  return (
    <Panel title="Plotline" icon={<Landmark className="w-4 h-4" />} accent="ember">
      {beats.length === 0 ? (
        <p className="text-sm text-muted-foreground italic py-6 text-center">
          The plotline builds itself from your session recaps and the armed session's prep.
        </p>
      ) : (
        <ol className="relative border-l border-primary/30 ml-3 space-y-4">
          {beats.map((b, i) => (
            <li key={i} className="pl-5 relative">
              <span className={cn(
                "absolute -left-[7px] top-1.5 w-3 h-3 rounded-full",
                b.kind === "now" ? "bg-arcane glow-arcane" : "bg-primary/60",
                b.kind === "future" && "opacity-60",
              )} />
              <div className="text-[10px] uppercase tracking-widest text-gold-soft">{b.label}</div>
              {b.id ? (
                <button
                  onClick={() => onOpen(b.id!)}
                  className="text-sm text-left hover:text-gold"
                >
                  {b.text}
                </button>
              ) : (
                <div className="text-sm">{b.text}</div>
              )}
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

/** Stat blocks for every monster in the tracker, as tabs. The tab follows
 * the initiative order — when a monster's turn comes up its sheet shows —
 * but the DM can flip to any other tab at will. */
function StatBlockPanel({ selectedId, onSelect, onOpenEntity }: {
  selectedId: string | null;
  onSelect: (id: string) => void;
  onOpenEntity: (id: string) => void;
}) {
  const state = useDmCombat();
  const party = useParty();
  const contentIndex = useContentIndex();
  const sorted = sortCombatants(state.combatants);
  const activeId = state.turnId ?? sorted[0]?.id ?? null;
  const hasStats = (c: { kind: string; ref: string | null }) =>
    c.kind === "monster" ? !!c.ref?.startsWith("monster-") : party.some((p) => p.id === c.ref);

  // PCs get their own tab; monsters one per stat block, so Hosh, Mildred… share "Bandit"
  const tabs: { key: string; label: string; pc: boolean }[] = [];
  for (const c of sorted) {
    if (!hasStats(c)) continue;
    const key = c.kind === "pc" ? c.id : c.ref!;
    if (tabs.some((t) => t.key === key)) continue;
    tabs.push({
      key,
      pc: c.kind === "pc",
      label: c.kind === "pc" ? c.name.split(" ")[0] : contentIndex.find((e) => e.id === c.ref)?.name ?? c.name,
    });
  }
  tabs.sort((a, b) => Number(a.pc) - Number(b.pc));

  // a new turn selects whoever's turn it is; clicks in between pick anyone
  useEffect(() => {
    const active = sorted.find((c) => c.id === activeId);
    if (active && hasStats(active)) onSelect(active.id);
  }, [activeId]);

  const fallback = sorted.find((c) => c.kind === "monster" && hasStats(c));
  const selected = sorted.find((c) => c.id === selectedId && hasStats(c)) ?? fallback;
  const currentKey = selected ? (selected.kind === "pc" ? selected.id : selected.ref) : null;
  const pc = selected?.kind === "pc" ? party.find((p) => p.id === selected.ref) : undefined;
  const sameType = selected?.kind === "monster" ? sorted.filter((c) => c.ref === selected.ref).map((c) => c.name) : [];
  const monster = useContentEntry<MonsterEntry>("monster", selected?.kind === "monster" ? selected.ref : null);

  return (
    <Panel title="Stat Block" icon={<Skull className="w-4 h-4" />} accent="ember">
      {tabs.length === 0 ? (
        <p className="text-sm text-muted-foreground italic py-6 text-center">
          Click a creature in the tracker to see its stats here.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1 mb-3">
            {tabs.map((t, i) => (
              <button
                key={t.key}
                onClick={() => {
                  const first = sorted.find((c) => (t.pc ? c.id === t.key : c.ref === t.key));
                  if (first) onSelect(first.id);
                }}
                className={cn(
                  "text-xs px-2.5 py-1 rounded-full border transition",
                  t.pc && !tabs[i - 1]?.pc && i > 0 && "ml-2",
                  t.key === currentKey
                    ? "bg-primary/20 border-[var(--gold)]/60 text-gold"
                    : "bg-black/20 border-border/50 text-muted-foreground hover:text-foreground hover:border-primary/40",
                  t.pc && t.key !== currentKey && "border-[var(--emerald-arcane)]/40",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          {sameType.length > 0 && (
            <p className="text-xs text-muted-foreground mb-2">
              {sameType.map((n, i) => (
                <span key={n + i} className={cn(n === selected?.name && "text-gold")}>
                  {i > 0 && " · "}{n}
                </span>
              ))}
            </p>
          )}
          {pc && selected ? (
            <PcStatBlock pc={pc} combatant={selected} onOpenSheet={() => onOpenEntity(pc.id)} />
          ) : monster ? (
            <div className="space-y-3">
              <div className="font-display text-xl text-gold">{monster.name}</div>
              <MonsterDetail monster={monster} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground italic py-4 text-center">Loading stat block…</p>
          )}
        </>
      )}
    </Panel>
  );
}

function SessionNpcsPanel({ onOpen }: { onOpen: (id: string) => void }) {
  const session = useActiveSession();
  const index = useCampaignIndex();
  const npcs = (session?.npcs ?? [])
    .map((name) => index.find((e) => e.type === "npc" && e.name.toLowerCase() === name.toLowerCase()))
    .filter((e): e is NonNullable<typeof e> => !!e)
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Panel title="Session NPCs" icon={<Users className="w-4 h-4" />}>
      {npcs.length === 0 ? (
        <p className="text-sm text-muted-foreground italic py-4 text-center">
          NPCs added to the armed session's prep appear here.
        </p>
      ) : (
        <ul className="space-y-2">
          {npcs.map((n) => (
            <li key={n.id}>
              <button
                onClick={() => onOpen(n.id)}
                className="w-full text-left flex items-start gap-3 p-2 rounded-lg bg-black/20 hover:bg-black/40 border border-transparent hover:border-primary/30"
              >
                {portraitUrl(n.fields) ? (
                  <img src={portraitUrl(n.fields)!} alt="" className="w-12 h-12 rounded-md object-cover shrink-0" />
                ) : (
                  <div className="w-12 h-12 rounded-md bg-arcane grid place-items-center shrink-0">
                    <Users className="w-5 h-5 text-primary-foreground" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-display text-gold">{n.name}</div>
                  <div className="text-[11px] uppercase tracking-widest text-muted-foreground">{entitySubline(n)}</div>
                  {n.excerpt && <p className="text-sm mt-1 line-clamp-2">{n.excerpt}</p>}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

