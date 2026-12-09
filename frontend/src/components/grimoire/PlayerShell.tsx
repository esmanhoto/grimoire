import type { ReactNode } from "react";

/** Phone-sized frame shared by the player pages (join and table view). */
export function PlayerShell({
  subtitle,
  aside,
  children,
}: {
  subtitle: string;
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 backdrop-blur-xl bg-background/60 border-b border-primary/30">
        <div className="max-w-md mx-auto px-4 py-3 flex items-center gap-3">
          <img
            src="/logo-mark.png"
            alt="DM Grimoire"
            className="w-10 h-10 rounded-lg object-cover ring-1 ring-[var(--gold)]/50 glow-gold"
          />
          <div className="flex-1 min-w-0">
            <div className="font-display text-xl text-gold tracking-widest leading-none">DM GRIMOIRE</div>
            <div className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground mt-0.5 truncate">
              {subtitle}
            </div>
          </div>
          {aside}
        </div>
      </header>
      {children}
    </div>
  );
}

export function PlayerNotice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="max-w-md mx-auto px-4 py-20 text-center space-y-4">
      <img
        src="/logo.png"
        alt="DM Grimoire"
        className="w-44 h-44 mx-auto rounded-full ring-1 ring-[var(--gold)]/40 glow-gold"
      />
      <div className="font-display text-2xl text-gold tracking-wider">{title}</div>
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  );
}
