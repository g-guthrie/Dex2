import type * as THREE from 'three'

export type PlayerId = 'player' | 'ai'
export type ShotType = 'flat' | 'topspin' | 'slice'
export type RallyState = 'preServe' | 'serveToss' | 'live' | 'pointOver'
export type ContactQuality = 'perfect' | 'good' | 'early' | 'late' | 'offBalance'
export type ServeSide = 'deuce' | 'ad'

export interface PlayerIntent {
  move: THREE.Vector2
  shotType: ShotType | null
  aim: THREE.Vector2
}

export interface BallContactResult {
  valid: boolean
  shotType: ShotType
  quality: ContactQuality
  launchVelocity: THREE.Vector3
  target: THREE.Vector3
  clearanceBias: number
}

export interface ScoreState {
  server: PlayerId
  serveSide: ServeSide
  playerPoints: number
  aiPoints: number
  playerLabel: string
  aiLabel: string
  faults: number
  isDeuce: boolean
  advantage: PlayerId | null
  winner: PlayerId | null
}

export interface MatchSummary {
  id: number
  playedAt: string
  winner: PlayerId
  playerPoints: number
  aiPoints: number
  server: PlayerId
  durationSeconds: number
  summary: string
}

export interface HudSnapshot {
  score: ScoreState
  rallyState: RallyState
  status: string
  feedback: string
  controls: string[]
  shotHint: string
  recentMatches: MatchSummary[]
}

export interface PlayerState {
  id: PlayerId
  position: THREE.Vector3
  velocity: THREE.Vector2
  facing: number
  hitFlash: number
  swingTimer: number
  homeAnchor: THREE.Vector3
}

export interface BallState {
  position: THREE.Vector3
  velocity: THREE.Vector3
  active: boolean
  lastHitter: PlayerId | null
  receiver: PlayerId | null
  shotType: ShotType
  quality: ContactQuality
  bouncesSinceHit: number
  isServe: boolean
  predictedLanding: THREE.Vector3 | null
}

export interface PointOutcome {
  type: 'point' | 'fault' | 'validServe'
  winner?: PlayerId
  reason: string
}
