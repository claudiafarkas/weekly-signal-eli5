"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function SiteFooter() {
  const pathname = usePathname();
  if (pathname.startsWith("/operator")) {
    return null;
  }

  return (
    <footer className="site-footer">
      <p>The Cloud&apos;s Gazette is the Sunday letter. The Weekly Signal is the quiet desk around it.</p>
      <p>
        <Link href="/about">About</Link>
        <span aria-hidden="true"> · </span>
        <Link href="/privacy">Privacy</Link>
        <span aria-hidden="true"> · </span>
        <Link href="/unsubscribe">Unsubscribe</Link>
        <span aria-hidden="true"> · </span>
        <Link href="/operator">Operator</Link>
      </p>
    </footer>
  );
}
