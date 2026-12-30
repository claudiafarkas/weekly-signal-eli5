"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/operator", label: "Dashboard" },
  { href: "/operator/research", label: "Research" },
  { href: "/operator/studio", label: "Studio" },
  { href: "/operator/archive", label: "Archive" },
  { href: "/operator/lineage", label: "Lineage" },
];

export function OperatorNav() {
  const pathname = usePathname();

  return (
    <nav className="operator-nav" aria-label="Operator">
      {links.map((link) => {
        const current =
          link.href === "/operator"
            ? pathname === "/operator"
            : pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link key={link.href} href={link.href} aria-current={current ? "page" : undefined}>
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
