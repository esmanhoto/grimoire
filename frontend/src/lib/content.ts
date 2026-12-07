// SRD + homebrew content served by the backend. The lightweight index is
// fetched once and fuzzy-searched locally so lookup stays instant/offline;
// full entries are fetched by id on demand.

import { useQuery } from "@tanstack/react-query";

export type ContentKind = "spell" | "monster" | "item" | "rule" | "feature" | "gear";

export type IndexEntry = { id: string; name: string; kind: ContentKind; meta: string };

export type SpellEntry = {
  id: string;
  name: string;
  level: number;
  school: string;
  classes: string[];
  castingTime: string;
  range: string;
  components: string;
  duration: string;
  concentration: boolean;
  body: string;
  book?: string;
  page?: number;
  contentSource: string;
};

export type MonsterEntry = {
  id: string;
  name: string;
  size: string;
  type: string;
  alignment: string;
  ac: number;
  initiativeBonus: number;
  hp: number;
  hpRoll: string;
  speed: string;
  abilities: Record<string, number>;
  saves: Record<string, number>;
  cr: string;
  xp: number;
  pb: number;
  passivePerception: number;
  body: string;
  contentSource: string;
  image?: string;
};

export type ItemEntry = {
  id: string;
  name: string;
  itemType: string;
  rarity: string;
  body: string;
  contentSource: string;
  book?: string;
  page?: number;
};

export type RuleEntry = { id: string; name: string; tag: string; body: string; contentSource: string };

export type FeatureSource = "class" | "subclass" | "species" | "background" | "feat" | "other";

export type FeatureEntry = {
  id: string;
  name: string;
  source: FeatureSource;
  origin: string;
  level: number;
  body: string;
};

export type GearEntry = { id: string; name: string; category: string; body: string; contentSource: string };

export async function fetchContentEntry<T>(kind: ContentKind, id: string): Promise<T> {
  const r = await fetch(`/api/content/${kind}/${id}`);
  if (!r.ok) throw new Error(`failed to load ${kind} ${id}`);
  return r.json() as Promise<T>;
}

export function useContentIndex(): IndexEntry[] {
  const { data } = useQuery({
    queryKey: ["content-index"],
    queryFn: async () => {
      const r = await fetch("/api/content/index");
      if (!r.ok) throw new Error("failed to load content index");
      return (await r.json()).entries as IndexEntry[];
    },
    staleTime: Infinity,
  });
  return data ?? [];
}

export function useContentEntry<T>(kind: ContentKind | null, id: string | null): T | undefined {
  const { data } = useQuery({
    queryKey: ["content", kind, id],
    queryFn: () => fetchContentEntry<T>(kind!, id!),
    enabled: kind != null && id != null,
    staleTime: Infinity,
  });
  return data;
}

// -- fuzzy search -----------------------------------------------------------

function tokenScore(text: string, token: string): number {
  const idx = text.indexOf(token);
  if (idx === 0) return 90;
  if (idx > 0) return text[idx - 1] === " " ? 80 : 60 - idx * 0.1;
  // subsequence fallback: "gbw" finds "Goblin Warrior"
  let i = 0;
  for (const ch of text) if (ch === token[i]) i++;
  return i === token.length ? 25 - (text.length - token.length) * 0.05 : -1;
}

export function fuzzySearch<T extends { name: string }>(pool: T[], query: string, limit = 30): T[] {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const scored: [number, T][] = [];
  for (const entry of pool) {
    const name = entry.name.toLowerCase();
    let total = 0;
    for (const t of tokens) {
      const s = tokenScore(name, t);
      if (s < 0) {
        total = -1;
        break;
      }
      total += s;
    }
    if (total >= 0) scored.push([total + (name === tokens.join(" ") ? 50 : 0), entry]);
  }
  return scored
    .sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name))
    .slice(0, limit)
    .map(([, e]) => e);
}

export type Book = { id: string; name: string; pageOffset: number };

export function useBooks(): Book[] {
  const { data } = useQuery({
    queryKey: ["books"],
    queryFn: async () => {
      const r = await fetch("/api/books");
      if (!r.ok) throw new Error("failed to load books");
      return (await r.json()).books as Book[];
    },
    staleTime: Infinity,
  });
  return data ?? [];
}
