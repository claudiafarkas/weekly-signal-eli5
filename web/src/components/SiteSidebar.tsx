"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const publicLinks = [
  { href: "/", label: "Letter", hint: "Sunday edition" },
  { href: "/about", label: "About", hint: "Who writes it" },
  { href: "/privacy", label: "Privacy", hint: "How addresses are used" },
];

const operatorLinks = [
  { href: "/operator", label: "Dashboard", hint: "What is stored now" },
  { href: "/operator/research", label: "Research", hint: "Articles and scores" },
  { href: "/operator/studio", label: "Studio", hint: "Briefs and drafts" },
  { href: "/operator/archive", label: "Archive", hint: "Saved editions" },
  { href: "/operator/lineage", label: "Lineage", hint: "Table and graph" },
];

export function SiteSidebar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const operatorArea = pathname.startsWith("/operator") && pathname !== "/operator/login";
  const links = operatorArea ? operatorLinks : publicLinks;

  return (
    <>
      <button
        className="sidebar-toggle"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Close menu" : "Menu"}
      </button>
      <aside className={`site-sidebar${open ? " is-open" : ""}`}>
        <Link href="/" className="site-mark" onClick={() => setOpen(false)}>
          The Weekly Signal
        </Link>
        <p className="sidebar-kicker">{operatorArea ? "Operator desk" : "Public letter"}</p>
        <nav className="sidebar-nav" aria-label={operatorArea ? "Operator" : "Site"}>
          {links.map((link) => {
            const current =
              link.href === "/" || link.href === "/operator"
                ? pathname === link.href
                : pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={current ? "page" : undefined}
                onClick={() => setOpen(false)}
              >
                <span>{link.label}</span>
                <small>{link.hint}</small>
              </Link>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          {operatorArea ? (
            <Link href="/" onClick={() => setOpen(false)}>
              Back to the letter
            </Link>
          ) : (
            <Link href="/operator" onClick={() => setOpen(false)}>
              Operator desk
            </Link>
          )}
        </div>
      </aside>
    </>
  );
}
