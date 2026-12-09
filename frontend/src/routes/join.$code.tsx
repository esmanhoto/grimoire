import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PlayerNotice, PlayerShell } from "@/components/grimoire/PlayerShell";
import { classIcon } from "@/lib/class-icons";
import { pairDevice, useJoinParty } from "@/lib/pairing";

export const Route = createFileRoute("/join/$code")({
  component: JoinView,
});

function JoinView() {
  const { code } = Route.useParams();
  const join = useJoinParty(code);
  const [choosing, setChoosing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = async (characterId: string) => {
    setChoosing(characterId);
    setError(null);
    try {
      await pairDevice(code, characterId);
      window.location.replace("/player");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setChoosing(null);
    }
  };

  if (join.isPending) return <PlayerShell subtitle="Join the table" />;
  if (join.isError) {
    return (
      <PlayerShell subtitle="Join the table">
        <PlayerNotice title="Can't join with this code">{join.error.message}</PlayerNotice>
      </PlayerShell>
    );
  }

  const party = join.data.party;
  return (
    <PlayerShell subtitle="Join the table">
      <div className="max-w-md mx-auto px-4 py-8 space-y-5">
        <div className="text-center space-y-2">
          <div className="font-display text-2xl text-gold tracking-wider">Who are you playing?</div>
          <p className="text-sm text-muted-foreground">
            This phone stays paired for the whole campaign, and you can edit only your own character.
          </p>
        </div>
        {party.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center">The DM hasn't added any characters yet.</p>
        ) : (
          <ul className="space-y-2">
            {party.map((p) => {
              const Icon = classIcon(p.class);
              return (
                <li key={p.id}>
                  <button
                    onClick={() => choose(p.id)}
                    disabled={choosing !== null}
                    className="ornate-frame w-full p-4 bg-black/30 hover:bg-arcane/20 flex items-center gap-3 text-left transition-colors disabled:opacity-60"
                  >
                    <Icon className="w-5 h-5 text-[var(--emerald-arcane)] shrink-0" />
                    <span className="font-display text-lg truncate">{p.name}</span>
                    <span className="ml-auto text-xs text-muted-foreground">
                      {choosing === p.id ? "Joining…" : p.class}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {error && <p className="text-sm text-[var(--blood)] text-center">{error}</p>}
      </div>
    </PlayerShell>
  );
}
