import { Vector2, Vector3 } from 'three'

import { AI_TUNING, COURT } from './constants'
import type { BallState, PlayerIntent, PlayerState, ShotType } from './types'

const tmpMove = new Vector2()

export class AiController {
  private readonly desiredAim = new Vector2(0, 1)
  private queuedShot: ShotType | null = null

  update(player: PlayerState, opponent: PlayerState, ball: BallState): PlayerIntent {
    const moveTarget = this.getMoveTarget(player, ball)
    tmpMove.set(moveTarget.x - player.position.x, moveTarget.y - player.position.z)

    if (tmpMove.lengthSq() > 1) {
      tmpMove.normalize()
    }

    if (ball.receiver === 'ai' && ball.active) {
      this.desiredAim.set(opponent.position.x * 0.18, 1).normalize()
      this.queuedShot = this.chooseShot(ball)
    } else {
      this.desiredAim.set(0, 1)
      this.queuedShot = null
    }

    return {
      move: tmpMove.clone(),
      shotType: this.queuedShot,
      aim: this.desiredAim.clone(),
    }
  }

  private chooseShot(ball: BallState): ShotType {
    if (ball.position.y > 1.7) {
      return 'slice'
    }
    if (Math.abs(ball.position.x) > 2.6) {
      return 'topspin'
    }
    return Math.abs(ball.position.x) < 1.2 ? 'flat' : 'topspin'
  }

  private getMoveTarget(player: PlayerState, ball: BallState): Vector2 {
    if (ball.receiver === 'ai' && ball.predictedLanding) {
      const intercept = new Vector3().copy(ball.predictedLanding)
      intercept.z += 1.2
      intercept.x *= AI_TUNING.anticipation
      intercept.z = Math.min(intercept.z, COURT.halfLength - 1)
      return new Vector2(intercept.x, intercept.z)
    }

    const recovery = new Vector3().copy(player.homeAnchor)
    recovery.x *= AI_TUNING.recoveryBias
    return new Vector2(recovery.x, recovery.z)
  }
}
