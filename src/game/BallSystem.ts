import { MathUtils, Vector2, Vector3 } from 'three'

import { COURT, GRAVITY, SHOT_TUNING } from './constants'
import type {
  BallContactResult,
  BallState,
  ContactQuality,
  PlayerId,
  PlayerState,
  PointOutcome,
  ServeSide,
  ShotType,
} from './types'

const strikeOrigin = new Vector3()
const shotTarget = new Vector3()
const launchVelocity = new Vector3()

function otherPlayer(player: PlayerId): PlayerId {
  return player === 'player' ? 'ai' : 'player'
}

function sideForZ(z: number): PlayerId {
  return z >= 0 ? 'player' : 'ai'
}

function isInsideSingles(position: Vector3): boolean {
  return (
    Math.abs(position.x) <= COURT.halfSinglesWidth &&
    Math.abs(position.z) <= COURT.halfLength
  )
}

function serviceBoxSign(receiver: PlayerId, serveSide: ServeSide): number {
  if (receiver === 'player') {
    return serveSide === 'deuce' ? 1 : -1
  }
  return serveSide === 'deuce' ? -1 : 1
}

function qualitySpread(quality: ContactQuality): number {
  switch (quality) {
    case 'perfect':
      return 0.08
    case 'good':
      return 0.28
    case 'early':
      return 0.7
    case 'late':
      return 0.82
    case 'offBalance':
      return 1.1
  }
}

export class BallSystem {
  readonly state: BallState = {
    position: new Vector3(0, 1, 0),
    velocity: new Vector3(),
    active: false,
    lastHitter: null,
    receiver: null,
    shotType: 'flat',
    quality: 'good',
    bouncesSinceHit: 0,
    isServe: false,
    predictedLanding: null,
  }

  resetForServe(
    server: PlayerId,
    serveSide: ServeSide,
    players: Record<PlayerId, PlayerState>,
    tossProgress = 0,
  ): void {
    const base = players[server].position
    const xOffset = server === 'player' ? 0.55 : -0.55
    const zOffset = server === 'player' ? -0.12 : 0.12
    const yOffset = 1.2 + Math.sin(tossProgress * Math.PI) * 2.1

    this.state.position.set(base.x + xOffset, yOffset, base.z + zOffset)
    this.state.velocity.set(0, 0, 0)
    this.state.active = tossProgress > 0
    this.state.lastHitter = server
    this.state.receiver = otherPlayer(server)
    this.state.shotType = 'flat'
    this.state.quality = 'good'
    this.state.bouncesSinceHit = 0
    this.state.isServe = true
    this.state.predictedLanding = this.predictServeLanding(server, serveSide)
  }

  launchServe(
    server: PlayerId,
    serveSide: ServeSide,
    shotType: ShotType,
    aim: Vector2,
  ): BallContactResult {
    const receiver = otherPlayer(server)
    const start = this.state.position.clone()
    const xBias = MathUtils.clamp(aim.x * 0.9, -0.8, 0.8)
    const targetX = serviceBoxSign(receiver, serveSide) * 2 + xBias
    const targetZ = receiver === 'ai' ? -3.25 : 3.25

    shotTarget.set(targetX, COURT.ballRadius, targetZ)
    launchVelocity.copy(this.solveLaunchVelocity(start, shotTarget, shotType, 'good', true))

    this.state.active = true
    this.state.position.copy(start)
    this.state.velocity.copy(launchVelocity)
    this.state.lastHitter = server
    this.state.receiver = receiver
    this.state.shotType = shotType
    this.state.quality = 'good'
    this.state.bouncesSinceHit = 0
    this.state.isServe = true
    this.updatePredictedLanding()

    return {
      valid: true,
      shotType,
      quality: 'good',
      launchVelocity: launchVelocity.clone(),
      target: shotTarget.clone(),
      clearanceBias: SHOT_TUNING[shotType].clearanceBias,
    }
  }

  tryHit(
    hitter: PlayerId,
    shotType: ShotType,
    aim: Vector2,
    players: Record<PlayerId, PlayerState>,
  ): BallContactResult | null {
    if (!this.state.active || this.state.receiver !== hitter || this.state.lastHitter === hitter) {
      return null
    }

    if (sideForZ(this.state.position.z) !== hitter) {
      return null
    }

    if (this.state.isServe && this.state.bouncesSinceHit === 0) {
      return null
    }

    const quality = this.evaluateContact(hitter, players[hitter])
    if (!quality) {
      return null
    }

    const receiver = otherPlayer(hitter)
    const start = strikeOrigin
      .copy(players[hitter].position)
      .setY(1.05)
      .add(new Vector3(0, 0, hitter === 'player' ? -0.82 : 0.82))

    shotTarget.copy(this.computeTarget(hitter, receiver, shotType, quality, aim, players))
    launchVelocity.copy(this.solveLaunchVelocity(start, shotTarget, shotType, quality, false))

    this.state.position.copy(start)
    this.state.velocity.copy(launchVelocity)
    this.state.active = true
    this.state.lastHitter = hitter
    this.state.receiver = receiver
    this.state.shotType = shotType
    this.state.quality = quality
    this.state.bouncesSinceHit = 0
    this.state.isServe = false
    this.updatePredictedLanding()

    return {
      valid: true,
      shotType,
      quality,
      launchVelocity: launchVelocity.clone(),
      target: shotTarget.clone(),
      clearanceBias: SHOT_TUNING[shotType].clearanceBias,
    }
  }

  update(dt: number, serveSide: ServeSide): PointOutcome | null {
    if (!this.state.active) {
      return null
    }

    const previousPosition = this.state.position.clone()

    this.state.position.addScaledVector(this.state.velocity, dt)
    this.state.velocity.y -= GRAVITY * dt

    const netEvent = this.checkNetCollision(previousPosition)
    if (netEvent) {
      return netEvent
    }

    if (this.state.position.y <= COURT.ballRadius && this.state.velocity.y < 0) {
      return this.handleBounce(serveSide)
    }

    if (
      Math.abs(this.state.position.x) > COURT.halfDoublesWidth + 6 ||
      Math.abs(this.state.position.z) > COURT.halfLength + 10 ||
      this.state.position.y < -2
    ) {
      return {
        type: 'point',
        winner: this.state.receiver ?? otherPlayer(this.state.lastHitter ?? 'player'),
        reason: 'Shot flies away.',
      }
    }

    this.updatePredictedLanding()
    return null
  }

  private predictServeLanding(server: PlayerId, serveSide: ServeSide): Vector3 {
    return new Vector3(serviceBoxSign(otherPlayer(server), serveSide) * 2, 0, server === 'player' ? -3.25 : 3.25)
  }

  private evaluateContact(hitter: PlayerId, player: PlayerState): ContactQuality | null {
    const attackSign = hitter === 'player' ? -1 : 1
    const forward = (this.state.position.z - player.position.z) * attackSign
    const lateral = Math.abs(this.state.position.x - player.position.x)
    const heightDelta = Math.abs(this.state.position.y - 1.05)
    const radial = Math.hypot(forward - 0.82, lateral)

    if (this.state.position.y < 0.28 || this.state.position.y > 2.4 || radial > 1.6) {
      return null
    }

    if (lateral > 0.78 || heightDelta > 0.95) {
      return 'offBalance'
    }

    if (Math.abs(forward - 0.82) < 0.14 && lateral < 0.26 && heightDelta < 0.25) {
      return 'perfect'
    }

    if (Math.abs(forward - 0.82) < 0.42 && lateral < 0.52 && heightDelta < 0.5) {
      return 'good'
    }

    return forward > 0.82 ? 'early' : 'late'
  }

  private computeTarget(
    hitter: PlayerId,
    receiver: PlayerId,
    shotType: ShotType,
    quality: ContactQuality,
    aim: Vector2,
    players: Record<PlayerId, PlayerState>,
  ): Vector3 {
    const tuning = SHOT_TUNING[shotType]
    const spread = qualitySpread(quality)
    const receiverSign = receiver === 'player' ? 1 : -1
    const lateralLimit = COURT.halfSinglesWidth + (quality === 'offBalance' ? 0.7 : 0.25)
    const baseAimX = Math.abs(aim.x) > 0.08 ? aim.x : Math.sign(players[hitter].position.x || 1) * -0.35
    const deterministicSwing = Math.sin(
      (players[hitter].position.x * 1.71 + players[hitter].position.z * 0.63 + this.state.position.y) * 2.13,
    )

    const depthBias =
      quality === 'late' ? -1.15 : quality === 'early' ? 0.65 : quality === 'offBalance' ? -0.45 : 0

    const targetX = MathUtils.clamp(
      baseAimX * (COURT.halfSinglesWidth - tuning.safeMargin) + deterministicSwing * spread,
      -lateralLimit,
      lateralLimit,
    )

    const targetZ = receiverSign * (tuning.safeDepth + depthBias)
    return new Vector3(targetX, COURT.ballRadius, targetZ)
  }

  private solveLaunchVelocity(
    start: Vector3,
    target: Vector3,
    shotType: ShotType,
    quality: ContactQuality,
    serve: boolean,
  ): Vector3 {
    const tuning = SHOT_TUNING[shotType]
    const qualityAdjustment =
      quality === 'perfect' ? -0.04 : quality === 'good' ? 0 : quality === 'offBalance' ? 0.1 : 0.06

    const flightTime = Math.max(0.52, tuning.flightTime + qualityAdjustment + (serve ? -0.16 : 0))
    const velocity = new Vector3(
      (target.x - start.x) / flightTime,
      (target.y - start.y + 0.5 * GRAVITY * flightTime * flightTime) / flightTime + tuning.clearanceBias,
      (target.z - start.z) / flightTime,
    )

    return velocity
  }

  private handleBounce(serveSide: ServeSide): PointOutcome | null {
    this.state.position.y = COURT.ballRadius
    this.state.bouncesSinceHit += 1

    const tuning = SHOT_TUNING[this.state.shotType]
    this.state.velocity.y = Math.abs(this.state.velocity.y) * tuning.bounceVertical
    this.state.velocity.x *= tuning.bounceForward
    this.state.velocity.z *= tuning.bounceForward

    const bounceSide = sideForZ(this.state.position.z)
    const receiver = this.state.receiver ?? 'player'

    if (this.state.bouncesSinceHit === 1) {
      if (this.state.isServe) {
        if (
          bounceSide !== receiver ||
          !this.isInServiceBox(this.state.position, receiver, serveSide)
        ) {
          return {
            type: 'fault',
            reason: 'Serve misses the box.',
          }
        }

        this.updatePredictedLanding()
        return {
          type: 'validServe',
          reason: 'Serve lands cleanly.',
        }
      }

      if (bounceSide !== receiver || !isInsideSingles(this.state.position)) {
        return {
          type: 'point',
          winner: receiver,
          reason: 'Shot lands out.',
        }
      }

      this.updatePredictedLanding()
      return null
    }

    if (this.state.bouncesSinceHit >= 2 && this.state.lastHitter) {
      return {
        type: 'point',
        winner: this.state.lastHitter,
        reason: 'Second bounce ends the rally.',
      }
    }

    this.updatePredictedLanding()
    return null
  }

  private isInServiceBox(position: Vector3, receiver: PlayerId, serveSide: ServeSide): boolean {
    const correctSign = serviceBoxSign(receiver, serveSide)
    const zMin = receiver === 'player' ? 0 : -COURT.serviceLineDistance
    const zMax = receiver === 'player' ? COURT.serviceLineDistance : 0

    return (
      Math.sign(position.x || correctSign) === correctSign &&
      Math.abs(position.x) <= COURT.halfSinglesWidth &&
      position.z >= zMin &&
      position.z <= zMax
    )
  }

  private checkNetCollision(previousPosition: Vector3): PointOutcome | null {
    const crossedNet =
      (previousPosition.z > 0 && this.state.position.z <= 0) ||
      (previousPosition.z < 0 && this.state.position.z >= 0)

    if (!crossedNet) {
      return null
    }

    const travel = this.state.position.z - previousPosition.z
    const t = travel === 0 ? 0 : -previousPosition.z / travel
    const netY = MathUtils.lerp(previousPosition.y, this.state.position.y, t)
    const netX = MathUtils.lerp(previousPosition.x, this.state.position.x, t)

    if (Math.abs(netX) > COURT.halfSinglesWidth + 0.2 || netY > COURT.netHeight) {
      return null
    }

    const receiver = this.state.receiver ?? otherPlayer(this.state.lastHitter ?? 'player')
    if (this.state.isServe) {
      return {
        type: 'fault',
        reason: 'Serve catches the tape.',
      }
    }

    return {
      type: 'point',
      winner: receiver,
      reason: 'Ball clips the net.',
    }
  }

  private updatePredictedLanding(): void {
    if (!this.state.active) {
      this.state.predictedLanding = null
      return
    }

    const yOffset = this.state.position.y - COURT.ballRadius
    const discriminant = this.state.velocity.y * this.state.velocity.y + 2 * GRAVITY * yOffset
    if (discriminant <= 0) {
      this.state.predictedLanding = null
      return
    }

    const timeToGround = (this.state.velocity.y + Math.sqrt(discriminant)) / GRAVITY
    if (timeToGround <= 0.02) {
      this.state.predictedLanding = null
      return
    }

    const landing = new Vector3(
      this.state.position.x + this.state.velocity.x * timeToGround,
      0,
      this.state.position.z + this.state.velocity.z * timeToGround,
    )
    this.state.predictedLanding = landing
  }
}
