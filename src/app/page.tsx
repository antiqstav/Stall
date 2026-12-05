import { DiscoveryApp } from "@/features/discovery/DiscoveryApp";
import { approxCenter } from "@/server/approxLocation";

export default async function Home() {
  return <DiscoveryApp approx={await approxCenter()} />;
}
