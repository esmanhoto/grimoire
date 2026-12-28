import { useEffect, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Link2, Pencil, Trash2, CornerUpLeft } from "lucide-react";
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription,
} from "@/components/ui/sheet";
import {
  useCampaignEntity, useCampaignMutations, renderWikiBody, portraitUrl,
  entitySubline, characterFromEntity, TYPE_LABEL, type CampaignEntity,
} from "@/lib/campaign";
import { CharacterSheet } from "@/components/grimoire/CharacterSheet";
import { ZoomableImage } from "@/components/grimoire/ZoomableImage";

export function EntitySheet({
  id,
  onClose,
  onNavigate,
  onEditPc,
}: {
  id: string | null;
  onClose: () => void;
  onNavigate: (id: string) => void;
  onEditPc: (entity: CampaignEntity) => void;
}) {
  const entity = useCampaignEntity(id);
  const router = useRouter();
  const { update, remove } = useCampaignMutations();
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [draftFields, setDraftFields] = useState<Record<string, string>>({});

  useEffect(() => setEditing(false), [id]);

  const startEdit = () => {
    if (!entity) return;
    if (entity.type === "pc") {
      onEditPc(entity);
      return;
    }
    setDraftName(entity.name);
    setDraftBody(entity.body);
    setDraftFields(
      Object.fromEntries(
        Object.entries(entity.fields)
          .filter(([, v]) => typeof v === "string" || typeof v === "number")
          .map(([k, v]) => [k, String(v)]),
      ),
    );
    setEditing(true);
  };

  const save = async () => {
    if (!entity) return;
    await update.mutateAsync({
      id: entity.id,
      name: draftName.trim() || entity.name,
      body: draftBody,
      fields: draftFields,
    });
    setEditing(false);
  };

  const del = async () => {
    if (!entity) return;
    if (!window.confirm(`Delete "${entity.name}"? The file is removed from disk.`)) return;
    await remove.mutateAsync(entity.id);
    onClose();
  };

  const bodyClick = (e: React.MouseEvent) => {
    const target = (e.target as HTMLElement).closest("[data-entity]");
    const targetId = target?.getAttribute("data-entity");
    if (targetId) return onNavigate(targetId);
    const href = (e.target as HTMLElement).closest("a[href^='/']")?.getAttribute("href");
    if (href) {
      e.preventDefault();
      onClose();
      router.history.push(href);
    }
  };

  const structuredFields = entity
    ? Object.entries(entity.fields).filter(([, v]) => typeof v === "object" && v !== null)
    : [];
  const badgeFields = entity
    ? Object.entries(entity.fields).filter(([k, v]) => typeof v !== "object" && k !== "portrait")
    : [];

  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full sm:max-w-xl glass-panel border-l-primary/30 overflow-y-auto">
        {entity && entity.type === "pc" && (
          <CharacterSheet
            c={characterFromEntity(entity)}
            onEdit={() => onEditPc(entity)}
            onDelete={del}
          />
        )}
        {entity && entity.type !== "pc" && !editing && (
          <>
            <SheetHeader className="border-b border-border/60 pb-4">
              <SheetTitle className="font-display text-2xl text-gold tracking-wider">{entity.name}</SheetTitle>
              <SheetDescription className="uppercase tracking-widest text-xs">
                {TYPE_LABEL[entity.type]} · {entitySubline(entity)}
              </SheetDescription>
            </SheetHeader>
            <div className="py-4 space-y-5">
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="gap-1.5 border-primary/40" onClick={startEdit}>
                  <Pencil className="w-3.5 h-3.5" /> Edit
                </Button>
                <Button size="sm" variant="outline" className="gap-1.5 border-[var(--blood)]/50 text-[var(--blood)] hover:bg-[var(--blood)]/10" onClick={del}>
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </Button>
              </div>

              {portraitUrl(entity.fields) && (
                <ZoomableImage src={portraitUrl(entity.fields)!} alt={entity.name} />
              )}

              {badgeFields.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {badgeFields
                    .map(([k, v]) => (
                      <Badge key={k} variant="outline" className="border-primary/30 text-gold-soft text-[11px]">
                        {k}: {String(v)}
                      </Badge>
                    ))}
                </div>
              )}

              <div
                className="srd-body text-sm leading-relaxed"
                onClick={bodyClick}
                dangerouslySetInnerHTML={{ __html: renderWikiBody(entity.body, entity.links) }}
              />

              {structuredFields.length > 0 && (
                <p className="text-[11px] text-muted-foreground italic">
                  Structured stats ({structuredFields.map(([k]) => k).join(", ")}) are stored in this
                  file's frontmatter and edited from the character tools.
                </p>
              )}

              {entity.backlinks.length > 0 && (
                <div>
                  <div className="text-[10px] uppercase tracking-widest text-gold-soft mb-1.5 flex items-center gap-1.5">
                    <CornerUpLeft className="w-3 h-3" /> Referenced by
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {entity.backlinks.map((b) => (
                      <button
                        key={b.id}
                        onClick={() => onNavigate(b.id)}
                        className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-[var(--purple-arcane)]/15 border border-[var(--purple-arcane)]/40 text-[var(--purple-arcane)] hover:bg-[var(--purple-arcane)]/30"
                      >
                        <Link2 className="w-3 h-3" /> {b.name}
                        <span className="opacity-60">{TYPE_LABEL[b.type]}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {entity && entity.type !== "pc" && editing && (
          <>
            <SheetHeader className="border-b border-border/60 pb-4">
              <SheetTitle className="font-display text-2xl text-gold tracking-wider">Edit · {entity.name}</SheetTitle>
              <SheetDescription className="uppercase tracking-widest text-xs">
                {TYPE_LABEL[entity.type]} · saved to {entity.id.replace(/^[a-z]+-/, "")}.md
              </SheetDescription>
            </SheetHeader>
            <div className="py-4 space-y-4">
              <label className="block text-xs uppercase tracking-widest text-gold-soft">
                Name
                <Input value={draftName} onChange={(e) => setDraftName(e.target.value)} className="mt-1 bg-black/30" />
              </label>
              {Object.entries(draftFields).map(([k, v]) => (
                <label key={k} className="block text-xs uppercase tracking-widest text-gold-soft">
                  {k}
                  <Input
                    value={v}
                    onChange={(e) => setDraftFields((f) => ({ ...f, [k]: e.target.value }))}
                    className="mt-1 bg-black/30"
                  />
                </label>
              ))}
              <label className="block text-xs uppercase tracking-widest text-gold-soft">
                Notes (markdown, [[wikilinks]] welcome)
                <Textarea
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  rows={12}
                  className="mt-1 bg-black/30 font-mono text-sm"
                />
              </label>
              <div className="flex gap-2">
                <Button onClick={save} disabled={update.isPending} className="bg-arcane text-primary-foreground shadow-arcane">
                  {update.isPending ? "Saving…" : "Save"}
                </Button>
                <Button variant="outline" onClick={() => setEditing(false)} className="border-border/60">
                  Cancel
                </Button>
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
