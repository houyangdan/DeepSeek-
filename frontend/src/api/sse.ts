export interface SseParser {
  push(chunk: string): void
  flush(): void
}

export function createSseParser(
  onEvent: (event: string, data: unknown) => void,
): SseParser {
  let buffer = ''

  function processBlock(block: string): void {
    let eventName = 'message'
    const dataLines: string[] = []

    for (const line of block.split('\n')) {
      if (line === '' || line.startsWith(':')) {
        continue
      }
      if (line.startsWith('event:')) {
        const name = line.slice('event:'.length).trim()
        eventName = name || 'message'
      } else if (line.startsWith('data:')) {
        let value = line.slice('data:'.length)
        if (value.startsWith(' ')) {
          value = value.slice(1)
        }
        dataLines.push(value)
      }
    }

    if (dataLines.length === 0) {
      return
    }

    try {
      const data: unknown = JSON.parse(dataLines.join('\n'))
      onEvent(eventName, data)
    } catch {
      // 解析失败的事件静默跳过，不中断后续事件
    }
  }

  function drain(): void {
    buffer = buffer.replace(/\r\n/g, '\n')
    let separatorIndex = buffer.indexOf('\n\n')
    while (separatorIndex !== -1) {
      const block = buffer.slice(0, separatorIndex)
      buffer = buffer.slice(separatorIndex + 2)
      if (block.trim()) {
        processBlock(block)
      }
      separatorIndex = buffer.indexOf('\n\n')
    }
  }

  return {
    push(chunk: string): void {
      buffer += chunk
      drain()
    },
    flush(): void {
      buffer = buffer.replace(/\r\n/g, '\n')
      const rest = buffer
      buffer = ''
      if (rest.trim()) {
        processBlock(rest)
      }
    },
  }
}
