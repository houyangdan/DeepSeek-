export interface User {
  id: number
  email: string
  username: string
  created_at: string
}

export interface Conversation {
  id: number
  title: string
  created_at: string
  updated_at: string
}

export interface Message {
  id: number
  role: 'user' | 'assistant'
  content: string
  created_at: string
}

export interface ConversationDetail extends Conversation {
  messages: Message[]
}

export interface Meta {
  llm_mode: 'deepseek' | 'mock'
  model: string
}

export interface ChatMeta {
  conversation: Conversation
  user_message: Message
}

export interface ChatDone {
  conversation: Conversation
  assistant_message: Message
}

export interface ChatErrorPayload {
  code: string
  message: string
  assistant_message?: Message
}

export interface ChatMessageUI {
  key: string
  id: number | null
  role: 'user' | 'assistant'
  content: string
  createdAt: string | null
  status?: 'streaming'
}

export interface LoginInput {
  email: string
  password: string
}

export interface RegisterInput {
  username: string
  email: string
  password: string
}
