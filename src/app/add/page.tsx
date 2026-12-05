import { AddWizard } from "@/features/contribute/AddWizard";
import { approxCenter } from "@/server/approxLocation";

export const metadata = { title: "Add a bathroom" };

export default async function Page() {
  return <AddWizard approx={await approxCenter()} />;
}
