import { redirect } from "next/navigation";

import { requireOperatorPage } from "@/lib/operator";

export const dynamic = "force-dynamic";

export default async function LineageRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; edition?: string }>;
}) {
  await requireOperatorPage();
  const params = await searchParams;
  const query = new URLSearchParams();
  query.set("view", params.view === "graph" ? "graph" : "list");
  if (params.edition) {
    query.set("edition", params.edition);
  }
  redirect(`/operator/letters?${query.toString()}`);
}
