"use client";

import { useState } from "react";

export function CopyButton({ text, className = "text-button" }: { text: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button className={className} type="button" onClick={() => void copy()}>
      {copied ? "Copied" : "Copy"}
    </button>
  );
}
