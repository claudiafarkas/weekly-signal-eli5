import { redirect } from "next/navigation";

import { requireOperatorPage } from "@/lib/operator";

export const dynamic = "force-dynamic";

export default async function ArchiveEditionRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireOperatorPage();
  const { id } = await params;
  redirect(`/operator/letters/${id}`);
}
