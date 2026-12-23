import {
  Children,
  isValidElement,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'

import { cn } from '../../lib/cn'

function extractText(node: ReactNode): string {
  if (typeof node === 'string') {
    return node
  }
  if (typeof node === 'number') {
    return String(node)
  }
  if (Array.isArray(node)) {
    return node.map(extractText).join('')
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children)
  }
  return ''
}

function CodeBlock({
  className,
  children,
}: {
  className?: string
  children?: ReactNode
}) {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
      }
    }
  }, [])

  const languageMatch = /language-([\w-]+)/.exec(className ?? '')
  const language = languageMatch ? languageMatch[1] : 'code'
  const rawCode = extractText(children).replace(/\n$/, '')

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(rawCode)
      setCopied(true)
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
      }
      timerRef.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      // 剪贴板不可用时忽略
    }
  }

  return (
    <div className="code-block">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-xs text-gray-300">
        <span className="font-mono">{language}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="rounded px-2 py-0.5 text-xs text-gray-300 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          {copied ? '已复制' : '复制'}
        </button>
      </div>
      <pre>
        <code className={className}>{children}</code>
      </pre>
    </div>
  )
}

const COMPONENTS: Components = {
  a({ href, children }) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-brand underline underline-offset-2 hover:text-brand-hover"
      >
        {children}
      </a>
    )
  },
  table({ children }) {
    return (
      <div className="my-3 overflow-x-auto">
        <table className="w-full border-collapse">{children}</table>
      </div>
    )
  },
  pre({ children }) {
    const codeElement = Children.toArray(children).find(
      (child): child is ReactElement<{ className?: string; children?: ReactNode }> =>
        isValidElement(child),
    )
    if (!codeElement) {
      return <pre>{children}</pre>
    }
    return (
      <CodeBlock className={codeElement.props.className}>
        {codeElement.props.children}
      </CodeBlock>
    )
  },
  code({ className, children }) {
    if (className && /(?:^|\s)(?:hljs|language-)/.test(className)) {
      return <code className={className}>{children}</code>
    }
    return (
      <code
        className={cn(
          'rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[0.85em] text-gray-800',
          className,
        )}
      >
        {children}
      </code>
    )
  },
}

export function MarkdownContent({ content }: { content: string }) {
  return (
    <div className="markdown-body">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        skipHtml
        components={COMPONENTS}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}
