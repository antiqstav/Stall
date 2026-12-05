import { DocPage } from "@/features/shell/DocPage";
import { LinkButton } from "@/ui/Button";

export default function NotFound() {
  return (
    <DocPage title="Page not found">
      <p>That page doesn&apos;t exist. The bathroom may have been removed or merged.</p>
      <LinkButton href="/">Back to the map</LinkButton>
    </DocPage>
  );
}
