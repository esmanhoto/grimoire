import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  BookOpen, Users, MapPin, Flag, Scroll, Plus, Link2, User,
  Search as SearchIcon, X, AudioLines, Landmark,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription,
} from "@/components/ui/dialog";
import {
  useCampaignIndex, useCampaignMutations, portraitUrl,
  entitySubline, TYPE_LABEL, type CampaignEntity, type EntityType,
} from "@/lib/campaign";
import { fuzzySearch } from "@/lib/content";
import { CharacterForm } from "@/components/grimoire/CharacterForm";
import { EntitySheet } from "@/components/grimoire/EntitySheet";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/campaign")({
  validateSearch: (s: Record<string, unknown>) => ({
    open: typeof s.open === "string" ? s.open : undefined,
  }),
  component: CampaignPage,
});

const tabs: { key: EntityType; label: string; icon: typeof Users }[] = [
  { key: "npc", label: "NPCs", icon: Users },
  { key: "location", label: "Locations", icon: MapPin },
  { key: "faction", label: "Factions", icon: Flag },
  { key: "quest", label: "Quests", icon: Scroll },
  { key: "recap", label: "Recaps", icon: BookOpen },
  { key: "lore", label: "Lore", icon: Landmark },
  { key: "pc", label: "Party", icon: User },
];

const TAB_STORAGE_KEY = "grimoire-campaign-tab";

// PC card color accent, matching the dashboard party cards
const COLOR_VAR: Record<string, string> = {
  gold: "--gold",
  purple: "--purple-arcane",
  emerald: "--emerald-arcane",
  ember: "--blood",
};

function CampaignPage() {
  const { open } = Route.useSearch();
  const navigate = useNavigate({ from: "/campaign" });
  const entities = useCampaignIndex();
  const [tab, setTabState] = useState<EntityType>(() => {
    const stored = localStorage.getItem(TAB_STORAGE_KEY) as EntityType | null;
    return stored && stored in TYPE_LABEL ? stored : "npc";
  });
  const setTab = (t: EntityType) => {
    setTabState(t);
    localStorage.setItem(TAB_STORAGE_KEY, t);
  };
  const [filter, setFilter] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [pcForm, setPcForm] = useState<{ entity: CampaignEntity | null } | null>(null);

  // Deep link from universal search: /campaign?open=<id>
  useEffect(() => {
    if (open) {
      setOpenId(open);
      const type = open.split("-", 1)[0] as EntityType;
      if (type in TYPE_LABEL) setTab(type);
      navigate({ search: { open: undefined }, replace: true });
    }
  }, [open, navigate]);

  const inTab = entities.filter((e) => e.type === tab);
  const data = filter.trim() ? fuzzySearch(inTab, filter, 60) : inTab;
  const IconFor = tabs.find((t) => t.key === tab)!.icon;

  return (
    <div className="max-w-[1600px] mx-auto px-4 md:px-8 py-6 space-y-6">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4">
        <div>
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-gold-soft">
            <div className="w-8 h-px bg-gold-gradient" /> The Grimoire
          </div>
          <h1 className="font-display text-3xl md:text-4xl text-gold tracking-wider">Campaign Wiki</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Markdown files on disk, cross-referenced with [[wikilinks]] — every NPC, place, oath, and cliffhanger.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 justify-end">
          <ExportContextButton />
          <ImportBeyondDialog onCreated={setOpenId} />
          <Button
            variant="outline"
            className="gap-2 border-primary/40"
            onClick={() => setPcForm({ entity: null })}
          >
            <User className="w-4 h-4" /> New Character
          </Button>
          <NewEntryDialog defaultType={tab} onCreated={setOpenId} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1 ornate-frame p-1 w-fit">
          {tabs.map((t) => {
            const active = tab === t.key;
            const Icon = t.icon;
            const count = entities.filter((e) => e.type === t.key).length;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={cn(
                  "px-4 py-2 rounded-md text-sm flex items-center gap-2 transition",
                  active ? "bg-gold-gradient text-primary-foreground" : "text-muted-foreground hover:text-gold hover:bg-secondary/40",
                )}
              >
                <Icon className="w-4 h-4" /> {t.label}
                <span className={cn("text-[10px]", active ? "opacity-80" : "text-muted-foreground/70")}>{count}</span>
              </button>
            );
          })}
        </div>
        <div className="relative flex-1 min-w-52 max-w-96">
          <SearchIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={`Filter ${TYPE_LABEL[tab].toLowerCase()}s…`}
            className="pl-10 pr-9 bg-black/30 border-border/60"
          />
          {filter && (
            <button
              onClick={() => setFilter("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {data.map((item) => (
          <button
            key={item.id}
            onClick={() => setOpenId(item.id)}
            className="text-left glass-panel p-4 hover:scale-[1.01] transition group"
            style={
              item.type === "pc"
                ? { borderTop: `2px solid var(${COLOR_VAR[String(item.fields.color)] ?? "--gold"})` }
                : undefined
            }
          >
            <div className="flex items-start gap-3">
              {portraitUrl(item.fields) ? (
                <img
                  src={portraitUrl(item.fields)!}
                  alt=""
                  loading="lazy"
                  className="w-11 h-11 rounded-lg object-cover object-top shrink-0 shadow-arcane border border-primary/30"
                />
              ) : (
                <div className="w-11 h-11 rounded-lg bg-arcane grid place-items-center shrink-0 shadow-arcane">
                  <IconFor className="w-5 h-5 text-primary-foreground" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="font-display text-lg text-gold group-hover:text-primary truncate">{item.name}</div>
                <div className="text-[11px] text-muted-foreground uppercase tracking-widest">{entitySubline(item)}</div>
                <p className="text-sm mt-2 line-clamp-2 text-foreground/80">{item.excerpt}</p>
              </div>
            </div>
          </button>
        ))}
        {data.length === 0 && (
          <p className="text-sm text-muted-foreground italic col-span-full py-8 text-center">
            Nothing here yet — add your first {TYPE_LABEL[tab].toLowerCase()}.
          </p>
        )}
      </div>

      <EntitySheet
        id={pcForm ? null : openId}
        onClose={() => setOpenId(null)}
        onNavigate={setOpenId}
        onEditPc={(entity) => setPcForm({ entity })}
      />
      <CharacterForm
        entity={pcForm?.entity ?? null}
        open={!!pcForm}
        onClose={(savedId) => {
          setPcForm(null);
          if (savedId) {
            setTab("pc");
            setOpenId(savedId);
          }
        }}
      />
    </div>
  );
}

/** Download campaign-context.json for D&D Listener: names and threads that
 * steer its transcription vocabulary and entity reconciliation. */
function ExportContextButton() {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/export/context");
      if (!r.ok) throw new Error(r.statusText);
      const blob = new Blob([JSON.stringify(await r.json(), null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "campaign-context.json";
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button
      variant="outline"
      className="gap-2 border-primary/40"
      onClick={run}
      disabled={busy}
      title="Download campaign-context.json. Grimoire already keeps ~/DnD Listener/campaign-context.json current after every change."
    >
      <AudioLines className="w-4 h-4" /> Listener Context
    </Button>
  );
}

function ImportBeyondDialog({ onCreated }: { onCreated: (id: string) => void }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    if (!v.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/import/dndbeyond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idOrUrl: v.trim() }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail ?? r.statusText);
      const created = await r.json();
      qc.invalidateQueries({ queryKey: ["campaign"] });
      qc.invalidateQueries({ queryKey: ["party"] });
      setOpen(false);
      setV("");
      onCreated(created.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2 border-primary/40"><Link2 className="w-4 h-4" /> Import from D&D Beyond</Button>
      </DialogTrigger>
      <DialogContent className="glass-panel border-primary/30 max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-xl text-gold tracking-wider">Import Character</DialogTitle>
          <DialogDescription>
            Unofficial endpoint; the sheet must be set to Public. The mapping is best-effort —
            review AC, HP, and features after importing.
          </DialogDescription>
        </DialogHeader>
        <Input
          value={v}
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && run()}
          placeholder="https://www.dndbeyond.com/characters/…"
          className="bg-black/30"
        />
        {error && <p className="text-sm text-[var(--blood)]">{error}</p>}
        <Button onClick={run} disabled={busy || !v.trim()} className="w-full bg-arcane text-primary-foreground shadow-arcane">
          {busy ? "Fetching…" : "Fetch & Import"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function NewEntryDialog({ defaultType, onCreated }: { defaultType: EntityType; onCreated: (id: string) => void }) {
  const { create } = useCampaignMutations();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<EntityType>(defaultType);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setType(defaultType), [defaultType, open]);

  const submit = async () => {
    if (!name.trim()) return;
    setError(null);
    try {
      const created = await create.mutateAsync({ type, name: name.trim() });
      setOpen(false);
      setName("");
      onCreated(created.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-2 bg-arcane text-primary-foreground shadow-arcane"><Plus className="w-4 h-4" /> Add Entry</Button>
      </DialogTrigger>
      <DialogContent className="glass-panel border-primary/30 max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-xl text-gold tracking-wider">New Entry</DialogTitle>
          <DialogDescription>Creates a Markdown file in your campaign folder.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setType(t.key)}
              className={cn(
                "text-xs px-2.5 py-1 rounded-full border transition",
                type === t.key
                  ? "bg-primary/20 border-[var(--gold)]/60 text-gold"
                  : "bg-black/20 border-border/50 text-muted-foreground hover:text-foreground",
              )}
            >
              {TYPE_LABEL[t.key]}
            </button>
          ))}
        </div>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder={`Name the ${TYPE_LABEL[type].toLowerCase()}…`}
          className="bg-black/30"
        />
        {error && <p className="text-sm text-[var(--blood)]">{error}</p>}
        <Button onClick={submit} disabled={create.isPending || !name.trim()} className="w-full bg-arcane text-primary-foreground shadow-arcane">
          {create.isPending ? "Creating…" : "Create & Open"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
