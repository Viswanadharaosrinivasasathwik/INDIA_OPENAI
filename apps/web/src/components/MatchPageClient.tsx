"use client";

import { AuthGate } from "./AuthGate";
import { ExternalMatchDetail } from "./ExternalMatchDetail";
import { MatchCentre } from "./MatchCentre";

export function MatchPageClient({ matchId }: { matchId: string }) {
  if (matchId === "demo") {
    return <MatchCentre matchId={matchId} />;
  }
  return (
    <AuthGate>
      {({ user, onLogout }) => (
        <ExternalMatchDetail matchId={matchId} user={user} onLogout={onLogout} />
      )}
    </AuthGate>
  );
}
