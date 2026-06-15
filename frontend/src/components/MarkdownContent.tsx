import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Components } from 'react-markdown';

type Variant = 'light' | 'dark';

function buildComponents(variant: Variant): Components {
  const isLight = variant === 'light';

  return {
    p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
    strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
    em: ({ children }) => <em className="italic">{children}</em>,
    ul: ({ children }) => <ul className="mb-2 list-disc space-y-1 pl-5 last:mb-0">{children}</ul>,
    ol: ({ children }) => <ol className="mb-2 list-decimal space-y-1 pl-5 last:mb-0">{children}</ol>,
    li: ({ children }) => <li className="leading-relaxed">{children}</li>,
    blockquote: ({ children }) => (
      <blockquote
        className={`mb-2 border-l-2 pl-3 last:mb-0 ${isLight ? 'border-white/40 text-white/90' : 'border-slate-300 text-slate-600'}`}
      >
        {children}
      </blockquote>
    ),
    code: ({ className, children }) => {
      const isBlock = className?.includes('language-');
      if (isBlock) {
        return (
          <code
            className={`block overflow-x-auto rounded-lg px-3 py-2 text-sm ${isLight ? 'bg-white/15' : 'bg-slate-100'}`}
          >
            {children}
          </code>
        );
      }
      return (
        <code
          className={`rounded px-1 py-0.5 text-[0.9em] ${isLight ? 'bg-white/20' : 'bg-slate-100 text-slate-800'}`}
        >
          {children}
        </code>
      );
    },
    pre: ({ children }) => (
      <pre className={`mb-2 overflow-x-auto rounded-lg last:mb-0 ${isLight ? 'bg-white/15' : 'bg-slate-100'}`}>
        {children}
      </pre>
    ),
    a: ({ href, children }) => (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={`underline underline-offset-2 ${isLight ? 'text-white hover:text-brand-100' : 'text-brand-600 hover:text-brand-700'}`}
      >
        {children}
      </a>
    ),
    h1: ({ children }) => <h1 className="mb-2 text-lg font-bold last:mb-0">{children}</h1>,
    h2: ({ children }) => <h2 className="mb-2 text-base font-bold last:mb-0">{children}</h2>,
    h3: ({ children }) => <h3 className="mb-2 text-sm font-bold last:mb-0">{children}</h3>,
    hr: () => <hr className={`my-3 ${isLight ? 'border-white/30' : 'border-slate-200'}`} />,
    table: ({ children }) => (
      <div className="mb-2 overflow-x-auto last:mb-0">
        <table className={`min-w-full text-sm ${isLight ? 'border-white/30' : 'border-slate-200'}`}>{children}</table>
      </div>
    ),
    th: ({ children }) => (
      <th
        className={`border px-2 py-1 text-left font-semibold ${isLight ? 'border-white/30' : 'border-slate-200 bg-slate-50'}`}
      >
        {children}
      </th>
    ),
    td: ({ children }) => (
      <td className={`border px-2 py-1 ${isLight ? 'border-white/30' : 'border-slate-200'}`}>{children}</td>
    ),
  };
}

export default function MarkdownContent({ content, variant = 'dark' }: { content: string; variant?: Variant }) {
  return (
    <div className="leading-relaxed [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={buildComponents(variant)}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
