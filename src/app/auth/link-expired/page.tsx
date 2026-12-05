import Link from "next/link";
import { DocPage } from "@/features/shell/DocPage";

export const metadata = { title: "Link expired", robots: { index: false } };

export default function Page() {
  return (
    <DocPage title="That link didn't work">
      <p>Email links from Stall work once and expire after a while. It may also have been opened in a different browser than the one you signed up in.</p>
      <ul>
        <li>To confirm your email, sign in — if it isn&apos;t confirmed yet, you can resend the link from there.</li>
        <li>To reset your password, choose “Forgot password?” on the sign-in screen for a fresh link.</li>
      </ul>
      <p>
        <Link href="/">Back to Stall</Link>
      </p>
    </DocPage>
  );
}
