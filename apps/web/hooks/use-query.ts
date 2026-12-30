import { useEffect, useState } from "react"

export function useQuery<T>(load: () => Promise<T>, key: string, poll = false) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState("")
  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout>
    setData(undefined)
    setError("")
    async function run() {
      try {
        const result = await load()
        if (active) {
          setData(result)
          setError("")
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : String(e))
      }
      if (active && poll) timer = setTimeout(run, 2000)
    }
    run()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [key, poll])
  return { data, error }
}
