"use client";

import { FormEvent, useState } from "react";

type Source = {
  article_id: string;
  title: string;
  publisher: string;
  url: string;
};

type Turn = {
  question: string;
  answer: string;
  sources: Source[];
};

export function BrainstormChat() {
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = question.trim();
    if (!next) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/operator/brainstorm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: next }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        answer?: string;
        sources?: Source[];
      };
      if (!response.ok || !payload.ok || !payload.answer) {
        setError(payload.error ?? "Brainstorming could not run.");
        return;
      }
      setTurns((current) => [
        ...current,
        { question: next, answer: payload.answer ?? "", sources: payload.sources ?? [] },
      ]);
      setQuestion("");
    } catch {
      setError("The brainstorming request could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="desk-card brainstorm brainstorm-wide" aria-labelledby="brainstorm-heading">
      <p className="kicker">Brainstorm</p>
      <h2 id="brainstorm-heading">Ask the stored research</h2>
      <p className="desk-copy">
        This chat retrieves stored articles and asks the model to stay inside those
        notes. It does not create drafts or publish anything.
      </p>
      <div className="chat-log">
        {turns.length === 0 ? (
          <p className="empty-copy">Ask about a stored story, a keep, or a possible angle.</p>
        ) : (
          turns.map((turn) => (
            <article className="chat-turn" key={`${turn.question}-${turn.answer.slice(0, 24)}`}>
              <p className="item-title">{turn.question}</p>
              <p className="desk-copy">{turn.answer}</p>
              {turn.sources.length > 0 ? (
                <ul className="source-list">
                  {turn.sources.map((source) => (
                    <li key={source.article_id}>
                      <a href={source.url}>{source.title}</a>
                      <span className="meta-line"> · {source.publisher}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </article>
          ))
        )}
      </div>
      <form className="chat-form" onSubmit={onSubmit}>
        <label htmlFor="brainstorm-question">Question</label>
        <textarea
          id="brainstorm-question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="What stored stories could become a newsletter brief?"
        />
        <button type="submit" disabled={busy}>
          {busy ? "Thinking…" : "Ask"}
        </button>
      </form>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
