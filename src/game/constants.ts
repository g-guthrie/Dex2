import type { PlayerId, ShotType } from './types'

export const COURT = {
  halfLength: 11.885,
  halfSinglesWidth: 4.115,
  halfDoublesWidth: 5.485,
  serviceLineDistance: 6.4,
  netHeight: 0.92,
  playerHeight: 1.8,
  ballRadius: 0.18,
}

export const PLAYER_TUNING = {
  maxSpeed: 6.9,
  acceleration: 28,
  damping: 11,
  strikeRadius: 1.55,
  lateralClampPadding: 0.45,
  baselineClampPadding: 0.65,
}

export const AI_TUNING = {
  maxSpeed: 6.3,
  anticipation: 0.88,
  recoveryBias: 0.74,
  topspinBias: 0.58,
  flatBias: 0.27,
}

export const SHOT_TUNING: Record<
  ShotType,
  {
    flightTime: number
    bounceVertical: number
    bounceForward: number
    safeDepth: number
    safeMargin: number
    clearanceBias: number
  }
> = {
  flat: {
    flightTime: 0.82,
    bounceVertical: 0.66,
    bounceForward: 0.9,
    safeDepth: 10.1,
    safeMargin: 0.95,
    clearanceBias: 0.15,
  },
  topspin: {
    flightTime: 0.98,
    bounceVertical: 0.82,
    bounceForward: 1.02,
    safeDepth: 10.6,
    safeMargin: 0.6,
    clearanceBias: 0.45,
  },
  slice: {
    flightTime: 1.05,
    bounceVertical: 0.58,
    bounceForward: 0.76,
    safeDepth: 9.2,
    safeMargin: 0.8,
    clearanceBias: 0.2,
  },
}

export const GRAVITY = 26

export const CAMERA_TUNING = {
  height: 6.25,
  distance: 15.3,
  smoothing: 0.085,
  targetSmoothing: 0.12,
}

export const CONTROL_HINTS = [
  'Move: WASD or arrow keys',
  'Flat: J',
  'Topspin: K',
  'Slice: L',
  'Restart game: R',
  'Toggle starting server: C before the first serve',
]

export const SHOT_LABELS: Record<ShotType, string> = {
  flat: 'Flat drive',
  topspin: 'Topspin roller',
  slice: 'Knife slice',
}

export const SIDE_SIGN: Record<PlayerId, number> = {
  player: 1,
  ai: -1,
}
