// Player devices pair once by scanning the DM's QR, then stay paired for the
// campaign. See backend/src/grimoire/pairing.py and player_server.py.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./campaign";

export type PartyMember = { id: string; name: string; class: string };

export type PlayerMe = { paired: false } | { paired: true; characterId: string; party: PartyMember[] };

export type JoinCode = { code: string; joinUrl: string; public: boolean; expiresIn: number };

export type PairedDevice = {
  id: string;
  characterId: string;
  characterName: string;
  pairedAt: string;
  lastSeen: string;
  online: boolean;
};

// -- player side --------------------------------------------------------------

export function usePlayerMe() {
  return useQuery({
    queryKey: ["player-me"],
    queryFn: () => api<PlayerMe>("/api/player/me"),
    retry: false,
  });
}

export function useJoinParty(code: string) {
  return useQuery({
    queryKey: ["join", code],
    queryFn: () => api<{ party: PartyMember[] }>(`/api/player/join/${encodeURIComponent(code)}`),
    retry: false,
  });
}

export function pairDevice(code: string, characterId: string): Promise<PlayerMe> {
  return api<PlayerMe>("/api/player/pair", {
    method: "POST",
    body: JSON.stringify({ code, characterId }),
  });
}

// -- DM side ----------------------------------------------------------------------

/** A fresh join code each time the QR dialog opens, renewed before it lapses. */
export function useJoinCode(open: boolean) {
  return useQuery({
    queryKey: ["pairing-code"],
    queryFn: () => api<JoinCode>("/api/pairing/code", { method: "POST" }),
    enabled: open,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchInterval: (q) => ((q.state.data?.expiresIn ?? 600) / 2) * 1000,
  });
}

export function usePairedDevices(open: boolean) {
  return useQuery({
    queryKey: ["paired-devices"],
    queryFn: () => api<{ devices: PairedDevice[] }>("/api/pairing/devices"),
    enabled: open,
    refetchInterval: 3000,
  });
}

export function useUnpair() {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ["paired-devices"] });
  const one = useMutation({
    mutationFn: (id: string) => api(`/api/pairing/devices/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: invalidate,
  });
  const all = useMutation({
    mutationFn: () => api("/api/pairing/devices", { method: "DELETE" }),
    onSuccess: invalidate,
  });
  return { one, all };
}
