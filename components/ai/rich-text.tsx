import { Fragment } from "react";
import { parseMarkdown, type Inline } from "@/lib/ai/markdown";

function Parts({ parts }: { parts: Inline[] }) {
  return parts.map((p, i) => {
    let node: React.ReactNode = p.text;
    if (p.code) node = <code className="rounded bg-background/60 px-1 py-0.5 font-mono text-[0.9em]">{node}</code>;
    if (p.italic) node = <em>{node}</em>;
    if (p.bold) node = <strong className="font-semibold">{node}</strong>;
    return <Fragment key={i}>{node}</Fragment>;
  });
}

// An assistant reply, formatted. Built from React elements only.
export function RichText({ text }: { text: string }) {
  return (
    <div className="grid gap-2">
      {parseMarkdown(text).map((b, i) =>
        b.type === "p" ? (
          <p key={i}>
            {b.lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                <Parts parts={l} />
              </Fragment>
            ))}
          </p>
        ) : b.type === "heading" ? (
          <p key={i} className="font-semibold">
            <Parts parts={b.parts} />
          </p>
        ) : b.type === "ul" ? (
          <ul key={i} className="grid list-disc gap-1 pl-5">
            {b.items.map((it, j) => (
              <li key={j}>
                <Parts parts={it} />
              </li>
            ))}
          </ul>
        ) : (
          <ol key={i} className="grid list-decimal gap-1 pl-5">
            {b.items.map((it, j) => (
              <li key={j}>
                <Parts parts={it} />
              </li>
            ))}
          </ol>
        ),
      )}
    </div>
  );
}
