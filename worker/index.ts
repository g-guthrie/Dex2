interface Env {
  DB: D1Database
}

interface MatchRecord {
  id: number
  played_at: string
  winner: 'player' | 'ai'
  player_points: number
  ai_points: number
  server: 'player' | 'ai'
  duration_seconds: number
  summary: string
}

function json(data: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(data), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
    ...init,
  })
}

async function handleGetMatches(env: Env): Promise<Response> {
  const result = await env.DB.prepare(
    `SELECT id, played_at, winner, player_points, ai_points, server, duration_seconds, summary
     FROM match_history
     ORDER BY id DESC
     LIMIT 8`,
  ).all<MatchRecord>()

  const matches = result.results.map((match) => ({
    id: match.id,
    playedAt: match.played_at,
    winner: match.winner,
    playerPoints: match.player_points,
    aiPoints: match.ai_points,
    server: match.server,
    durationSeconds: match.duration_seconds,
    summary: match.summary,
  }))

  return json({ matches })
}

async function handleSaveMatch(request: Request, env: Env): Promise<Response> {
  const payload = await request.json<{
    winner?: 'player' | 'ai'
    playerPoints?: number
    aiPoints?: number
    server?: 'player' | 'ai'
    durationSeconds?: number
    summary?: string
  }>()

  if (
    (payload.winner !== 'player' && payload.winner !== 'ai') ||
    (payload.server !== 'player' && payload.server !== 'ai') ||
    typeof payload.playerPoints !== 'number' ||
    typeof payload.aiPoints !== 'number' ||
    typeof payload.durationSeconds !== 'number' ||
    typeof payload.summary !== 'string'
  ) {
    return json({ error: 'Invalid match payload' }, { status: 400 })
  }

  await env.DB.prepare(
    `INSERT INTO match_history (
      played_at,
      winner,
      player_points,
      ai_points,
      server,
      duration_seconds,
      summary
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      new Date().toISOString(),
      payload.winner,
      payload.playerPoints,
      payload.aiPoints,
      payload.server,
      Math.max(1, Math.round(payload.durationSeconds)),
      payload.summary.trim().slice(0, 180),
    )
    .run()

  return json({ ok: true }, { status: 201 })
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/api/health') {
      return json({
        ok: true,
        service: 'topspin-court-prototype',
        now: new Date().toISOString(),
      })
    }

    if (url.pathname === '/api/matches' && request.method === 'GET') {
      return handleGetMatches(env)
    }

    if (url.pathname === '/api/matches' && request.method === 'POST') {
      return handleSaveMatch(request, env)
    }

    if (url.pathname === '/' && request.method === 'GET') {
      return json({
        ok: true,
        service: 'topspin-court-prototype-api',
        routes: ['/api/health', '/api/matches'],
      })
    }

    return json({ error: 'Not found' }, { status: 404 })
  },
} satisfies ExportedHandler<Env>
