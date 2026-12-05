import { RatePage } from "@/features/bathroom/RatePage";

export const metadata = { title: "Rate your visit" };

export default async function Page({ params }: { params: Promise<{ ref: string }> }) {
  return <RatePage bathroomRef={(await params).ref} />;
}
