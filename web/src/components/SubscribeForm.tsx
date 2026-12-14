"use client";

import { FormEvent, useState } from "react";

type Phase = "idle" | "submitting" | "saved" | "duplicate";

export function SubscribeForm() {
  const [email, setEmail] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [hosted, setHosted] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPhase("submitting");

    try {
      const response = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        alreadyJoined?: boolean;
        storage?: "hosted" | "local";
      };

      if (!response.ok || !payload.ok) {
        setPhase("idle");
        setError(payload.error ?? "Something went wrong. Try again.");
        return;
      }

      setHosted(payload.storage === "hosted");
      setPhase(payload.alreadyJoined ? "duplicate" : "saved");
    } catch {
      setPhase("idle");
      setError("The signup page could not be reached. Try again.");
    }
  }

  if (phase === "saved" || phase === "duplicate") {
    return (
      <div className="status" role="status">
        <h2>{phase === "saved" ? "You're on the list." : "Already on the list."}</h2>
        <p className="status-copy">
          {hosted
            ? phase === "saved"
              ? "The next issue arrives Sunday morning."
              : "This address already gets the Sunday letter."
            : phase === "saved"
              ? "This machine saved your address. A confirmation email starts once sending is connected. Nothing has been mailed yet."
              : "This address is already stored on this machine. Nothing has been mailed."}
        </p>
        <button
          className="text-button"
          type="button"
          onClick={() => {
            setEmail("");
            setPhase("idle");
          }}
        >
          Use a different address
        </button>
      </div>
    );
  }

  return (
    <form className="subscribe" onSubmit={onSubmit} noValidate>
      <label htmlFor="email">Email address</label>
      <div className="fields">
        <input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
          disabled={phase === "submitting"}
        />
        <button type="submit" disabled={phase === "submitting"}>
          {phase === "submitting" ? "Saving…" : "Get Sunday's issue free"}
        </button>
      </div>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : (
        <p className="fine-print">
          Free. Issue 002 lands next Sunday. Unsubscribe any time.
        </p>
      )}
    </form>
  );
}
