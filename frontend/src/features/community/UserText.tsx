import { splitLinks } from './lib/links';

/** Text written by a user: always rendered as text, line breaks kept, only http(s) addresses become links (never raw HTML). */
export function UserText({ text, testId, className = '' }: { text: string; testId?: string; className?: string }) {
  return (
    <p data-testid={testId} className={`whitespace-pre-wrap text-pretty break-words ${className}`}>
      {splitLinks(text).map((part, i) =>
        part.href ? (
          <a key={i} href={part.href} target="_blank" rel="noopener noreferrer nofollow ugc" className="text-accent underline-offset-4 hover:underline">
            {part.text}
          </a>
        ) : (
          part.text
        ),
      )}
    </p>
  );
}
