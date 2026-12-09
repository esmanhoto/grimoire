import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Smartphone, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { usePairedDevices, useJoinCode, useUnpair } from "@/lib/pairing";
import { cn } from "@/lib/utils";

function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export function PlayerPairingDialog() {
  const [open, setOpen] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const code = useJoinCode(open);
  const devices = usePairedDevices(open);
  const unpair = useUnpair();
  const list = devices.data?.devices ?? [];

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setConfirmAll(false);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2 border-primary/40 text-gold hover:text-gold hover:bg-primary/10">
          <Smartphone className="w-4 h-4" />
          <span className="hidden sm:inline">Player View</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="glass-panel border-primary/30 max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl text-gold tracking-wider">Player View</DialogTitle>
          <DialogDescription>
            Players scan this once and pick their character. Their phone stays paired for the campaign and
            shows the tracker whenever combat starts.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center gap-3 pt-2">
          <div className="p-4 rounded-xl bg-parchment ornate-frame glow-gold">
            {code.data ? (
              <QRCodeSVG value={code.data.joinUrl} size={200} bgColor="transparent" fgColor="#1a1108" level="M" />
            ) : (
              <div className="w-[200px] h-[200px]" />
            )}
          </div>
          {code.data && <code className="text-xs text-gold select-all break-all text-center">{code.data.joinUrl}</code>}
          {code.isError && (
            <p className="text-xs text-[var(--blood)] text-center">Couldn't create a join code: {code.error.message}</p>
          )}
          {code.data && (
            <p className="text-xs text-muted-foreground text-center max-w-xs">
              {code.data.public
                ? "Works over mobile data, no shared Wi-Fi needed."
                : "Phones must be on the same Wi-Fi as this machine. Set GRIMOIRE_PLAYER_URL to a Tailscale Funnel address to join over mobile data."}{" "}
              The code stops working 10 minutes after you close this.
            </p>
          )}
        </div>

        <div className="border-t border-border/60 pt-3 space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-[10px] uppercase tracking-[0.25em] text-gold-soft">Paired phones</div>
            {list.length > 0 && (
              <button
                onClick={() => {
                  if (confirmAll) {
                    unpair.all.mutate();
                    setConfirmAll(false);
                  } else {
                    setConfirmAll(true);
                  }
                }}
                className={cn(
                  "text-xs underline underline-offset-2",
                  confirmAll ? "text-[var(--blood)]" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {confirmAll ? "Click again to unpair all" : "Unpair all"}
              </button>
            )}
          </div>
          {list.length === 0 ? (
            <p className="text-xs text-muted-foreground">No phones paired yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {list.map((d) => (
                <li key={d.id} className="flex items-center gap-2 text-sm">
                  <span
                    className={cn(
                      "w-1.5 h-1.5 rounded-full shrink-0",
                      d.online ? "bg-[var(--emerald-arcane)]" : "bg-muted-foreground/40",
                    )}
                  />
                  <span className="font-display text-gold truncate">{d.characterName}</span>
                  <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                    {d.online ? "online" : `seen ${timeAgo(d.lastSeen)}`}
                  </span>
                  <button
                    onClick={() => unpair.one.mutate(d.id)}
                    title="Unpair this phone"
                    aria-label={`Unpair ${d.characterName}'s phone`}
                    className="ml-auto p-1 rounded text-muted-foreground hover:text-[var(--blood)] hover:bg-[var(--blood)]/10"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
