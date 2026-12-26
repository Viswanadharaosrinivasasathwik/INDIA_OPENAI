import { MatchPageClient } from "@/components/MatchPageClient";

export default async function MatchPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MatchPageClient matchId={decodeURIComponent(id)} />;
}
