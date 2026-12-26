"use client";

import { AuthGate } from "@/components/AuthGate";
import { HomeDashboard } from "@/components/HomeDashboard";

export default function HomePage() {
  return (
    <AuthGate>
      {({ user, onLogout }) => (
        <HomeDashboard user={user} onLogout={onLogout} />
      )}
    </AuthGate>
  );
}
