import { redirect } from "next/navigation";

import { requireOperatorPage } from "@/lib/operator";

export const dynamic = "force-dynamic";

export default async function GraphRedirectPage() {
  await requireOperatorPage();
  redirect("/operator/letters?view=graph");
}
