import { BrandMark } from './components/BrandMark'

function App() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-white text-gray-900">
      <BrandMark size={56} />
      <h1 className="text-2xl font-semibold">DeepSeek</h1>
    </main>
  )
}

export default App
