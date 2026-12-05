import { EditPage } from "@/features/contribute/EditPage";

export const metadata = { title: "Suggest an edit" };

export default async function Page({ params }: { params: Promise<{ ref: string }> }) {
  return <EditPage bathroomRef={(await params).ref} />;
}
