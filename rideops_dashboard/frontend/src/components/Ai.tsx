import { type ReactNode, useState } from "react";

export function AiPanel({ title, note, action, children }: { title: string; note: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <section className="panel ai-panel">
      <div className="note-head">
        <h2>
          <span className="ai-badge">AI</span>
          {title}
        </h2>
        {action}
      </div>
      <p className="panel-note ai-explain">{note}</p>
      {children}
    </section>
  );
}

export function AiError({ message }: { message: string | null }) {
  return message ? (
    <div className="verdict tone-warn" role="alert">
      {message}
    </div>
  ) : null;
}

export function CopyButton({ text, label = "Copy", disabled }: { text: string; label?: string; disabled?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="btn ghost"
      disabled={disabled}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? "Copied" : label}
    </button>
  );
}
