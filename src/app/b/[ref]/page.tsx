import type { Metadata } from "next";
import { idFromRef } from "@/domain/text";
import { BathroomPage } from "@/features/bathroom/BathroomPage";
import { getRow } from "@/server/repos/bathrooms";
import { ensureDemoSeeded } from "@/server/seed";

// Always render at request time: listing status and names can change at any moment.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ ref: string }> };

/** Metadata names the place only. Codes never appear in titles, descriptions or previews. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  try {
    await ensureDemoSeeded();
    const row = await getRow(idFromRef((await params).ref));
    if (!row || row.listing_status === "removed") return { title: "Bathroom not found" };
    const name = row.label ? `${row.v_name} · ${row.label}` : row.v_name;
    return { title: name, description: `Bathroom at ${row.v_name} on Stall — access details, hours and community ratings.`, robots: row.is_sample ? { index: false } : undefined };
  } catch {
    return { title: "Bathroom" };
  }
}

export default async function Page({ params }: Props) {
  const { ref } = await params;
  return <BathroomPage bathroomRef={ref} />;
}
