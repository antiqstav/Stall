import type { Metadata } from "next";
import { idFromRef } from "@/domain/text";
import { VenuePage } from "@/features/venue/VenuePage";
import { one } from "@/server/db";
import { ensureDemoSeeded } from "@/server/seed";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ ref: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  try {
    await ensureDemoSeeded();
    const v = await one<{ name: string; is_sample: number }>("SELECT name, is_sample FROM venues WHERE id = ?", idFromRef((await params).ref));
    if (!v) return { title: "Place not found" };
    return {
      title: `Bathrooms at ${v.name}`,
      description: `Every bathroom at ${v.name} on Stall, by floor, with directions inside.`,
      robots: v.is_sample ? { index: false } : undefined,
    };
  } catch {
    return { title: "Place" };
  }
}

export default async function Page({ params }: Props) {
  const { ref } = await params;
  return <VenuePage venueRef={ref} />;
}
