import { useEffect, useMemo, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { BookOpen, ExternalLink } from "lucide-react";
import { Panel } from "@/components/grimoire/Panel";
import { renderWikiBody, useCampaignEntity, useCampaignIndex } from "@/lib/campaign";
import { cn } from "@/lib/utils";

type Section = { title: string; body: string };

export function splitSections(markdown: string): { intro: string; sections: Section[] } {
  const intro: string[] = [];
  const sections: { title: string; lines: string[] }[] = [];
  let fenced = false;
  for (const line of markdown.split("\n")) {
    if (line.trimStart().startsWith("```")) fenced = !fenced;
    const heading = fenced ? null : /^##\s+(.+)$/.exec(line);
    if (heading) sections.push({ title: heading[1].trim(), lines: [] });
    else (sections.length ? sections[sections.length - 1].lines : intro).push(line);
  }
  const tidy = (lines: string[]) => lines.join("\n").replace(/(\s*\n\s*-{3,}\s*)+$/, "").trim();
  return { intro: tidy(intro), sections: sections.map((s) => ({ title: s.title, body: tidy(s.lines) })) };
}

const tabLabel = (title: string) => title.replace(/\s*\([^)]*\)\s*$/, "");

export function PlaybookPanel({ name, onOpen, className }: {
  name: string;
  onOpen: (id: string) => void;
  className?: string;
}) {
  const index = useCampaignIndex();
  const router = useRouter();
  const match = index.find((e) => e.name.toLowerCase() === name.toLowerCase());
  const entity = useCampaignEntity(match?.id ?? null);
  const { intro, sections } = useMemo(() => splitSections(entity?.body ?? ""), [entity?.body]);

  const storageKey = match ? `grimoire.playbook-tab.${match.id}` : null;
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => setCurrent(storageKey ? localStorage.getItem(storageKey) : null), [storageKey]);
  const pick = (title: string) => {
    setCurrent(title);
    if (storageKey) localStorage.setItem(storageKey, title);
  };
  const section = sections.find((s) => s.title === current) ?? sections[0];

  const followLink = (e: React.MouseEvent) => {
    const id = (e.target as HTMLElement).closest("[data-entity]")?.getAttribute("data-entity");
    if (id) return onOpen(id);
    const href = (e.target as HTMLElement).closest("a[href^='/']")?.getAttribute("href");
    if (href) {
      e.preventDefault();
      router.history.push(href);
    }
  };

  return (
    <Panel
      title="Playbook"
      icon={<BookOpen className="w-4 h-4" />}
      accent="purple"
      className={className}
      bodyClassName="p-4 flex flex-col"
      actions={
        match && (
          <button
            onClick={() => onOpen(match.id)}
            className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-gold"
          >
            {match.name} <ExternalLink className="w-3 h-3" />
          </button>
        )
      }
    >
      {!match ? (
        <p className="text-sm text-muted-foreground italic py-6 text-center">
          No note named “{name}”. Fix the playbook on the Prep page.
        </p>
      ) : !entity ? (
        <p className="text-sm text-muted-foreground italic py-6 text-center">Loading playbook…</p>
      ) : (
        <>
          {intro && section && (
            <div
              className="srd-body text-xs text-muted-foreground mb-2"
              onClick={followLink}
              dangerouslySetInnerHTML={{ __html: renderWikiBody(intro, entity.links) }}
            />
          )}
          {sections.length > 1 && (
            <div className="flex flex-wrap gap-1 mb-3">
              {sections.map((s) => (
                <button
                  key={s.title}
                  onClick={() => pick(s.title)}
                  className={cn(
                    "text-xs px-2.5 py-1 rounded-full border transition",
                    s === section
                      ? "bg-primary/20 border-[var(--gold)]/60 text-gold"
                      : "bg-black/20 border-border/50 text-muted-foreground hover:text-foreground hover:border-primary/40",
                  )}
                >
                  {tabLabel(s.title)}
                </button>
              ))}
            </div>
          )}
          <div
            className="srd-body text-sm leading-relaxed flex-1 min-h-0 overflow-y-auto pr-1 max-h-[70vh] lg:max-h-none"
            onClick={followLink}
            dangerouslySetInnerHTML={{
              __html: renderWikiBody(section ? section.body : entity.body, entity.links),
            }}
          />
        </>
      )}
    </Panel>
  );
}
