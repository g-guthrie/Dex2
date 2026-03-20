import { Vector2 } from 'three'

import type { PlayerIntent, ShotType } from './types'

const MOVE_KEYS: Record<string, Vector2> = {
  ArrowUp: new Vector2(0, -1),
  ArrowDown: new Vector2(0, 1),
  ArrowLeft: new Vector2(-1, 0),
  ArrowRight: new Vector2(1, 0),
  w: new Vector2(0, -1),
  a: new Vector2(-1, 0),
  s: new Vector2(0, 1),
  d: new Vector2(1, 0),
}

const SHOT_KEYS: Record<string, ShotType> = {
  j: 'flat',
  k: 'topspin',
  l: 'slice',
}

export class InputController {
  private readonly pressed = new Set<string>()
  private queuedShot: { type: ShotType; ttl: number } | null = null
  private aim = new Vector2(0, -1)
  private restartRequested = false
  private toggleServerRequested = false
  private readonly handleKeyDown = (event: KeyboardEvent) => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
    if (key in SHOT_KEYS) {
      event.preventDefault()
      this.queuedShot = {
        type: SHOT_KEYS[key],
        ttl: 0.18,
      }
      return
    }
    if (key === 'r') {
      this.restartRequested = true
      return
    }
    if (key === 'c') {
      this.toggleServerRequested = true
      return
    }
    this.pressed.add(key)
  }

  private readonly handleKeyUp = (event: KeyboardEvent) => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
    this.pressed.delete(key)
  }

  attach(): void {
    window.addEventListener('keydown', this.handleKeyDown)
    window.addEventListener('keyup', this.handleKeyUp)
  }

  detach(): void {
    window.removeEventListener('keydown', this.handleKeyDown)
    window.removeEventListener('keyup', this.handleKeyUp)
  }

  update(dt: number): void {
    if (this.queuedShot) {
      this.queuedShot.ttl -= dt
      if (this.queuedShot.ttl <= 0) {
        this.queuedShot = null
      }
    }
  }

  consumeRestartRequest(): boolean {
    const requested = this.restartRequested
    this.restartRequested = false
    return requested
  }

  consumeToggleServerRequest(): boolean {
    const requested = this.toggleServerRequested
    this.toggleServerRequested = false
    return requested
  }

  clearShotQueue(): void {
    this.queuedShot = null
  }

  getIntent(): PlayerIntent {
    const move = new Vector2()
    for (const [key, vector] of Object.entries(MOVE_KEYS)) {
      if (this.pressed.has(key)) {
        move.add(vector)
      }
    }

    if (move.lengthSq() > 1) {
      move.normalize()
    }

    if (move.lengthSq() > 0.0001) {
      this.aim.copy(move)
    }

    return {
      move,
      shotType: this.queuedShot?.type ?? null,
      aim: this.aim.clone(),
    }
  }
}
