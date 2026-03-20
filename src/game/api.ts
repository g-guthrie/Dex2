import type { MatchSummary, PlayerId } from './types'

interface MatchPayload {
  winner: PlayerId
  playerPoints: number
  aiPoints: number
  server: PlayerId
  durationSeconds: number
  summary: string
}

export async function fetchRecentMatches(): Promise<MatchSummary[]> {
  const response = await fetch('/api/matches')
  if (!response.ok) {
    throw new Error(`Failed to load matches: ${response.status}`)
  }
  const payload = (await response.json()) as { matches: MatchSummary[] }
  return payload.matches
}

export async function saveMatch(payload: MatchPayload): Promise<void> {
  const response = await fetch('/api/matches', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    throw new Error(`Failed to save match: ${response.status}`)
  }
}
