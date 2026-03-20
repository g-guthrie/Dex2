import {
  Clock,
  MathUtils,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'

import { AiController } from './AiController'
import { BallSystem } from './BallSystem'
import { CameraRig } from './CameraRig'
import { CONTROL_HINTS, COURT, PLAYER_TUNING, SHOT_LABELS } from './constants'
import { InputController } from './InputController'
import { MatchRules } from './MatchRules'
import { createSceneObjects, updatePlayerVisual } from './SceneFactory'
import { fetchRecentMatches, saveMatch } from './api'
import type {
  BallContactResult,
  HudSnapshot,
  MatchSummary,
  PlayerId,
  PlayerIntent,
  PlayerState,
  PointOutcome,
  ShotType,
} from './types'

declare global {
  interface Window {
    __tennisDebug?: {
      getSnapshot: () => HudSnapshot
      forcePoint: (winner: PlayerId) => void
      restart: () => void
    }
  }
}

const serveAim = new Vector2()

function otherPlayer(player: PlayerId): PlayerId {
  return player === 'player' ? 'ai' : 'player'
}

function clampPlayerPosition(player: PlayerState): void {
  player.position.x = MathUtils.clamp(
    player.position.x,
    -COURT.halfSinglesWidth + PLAYER_TUNING.lateralClampPadding,
    COURT.halfSinglesWidth - PLAYER_TUNING.lateralClampPadding,
  )

  if (player.id === 'player') {
    player.position.z = MathUtils.clamp(
      player.position.z,
      0.7,
      COURT.halfLength - PLAYER_TUNING.baselineClampPadding,
    )
    return
  }

  player.position.z = MathUtils.clamp(
    player.position.z,
    -COURT.halfLength + PLAYER_TUNING.baselineClampPadding,
    -0.7,
  )
}

export class Game {
  private readonly root: HTMLElement
  private readonly stage: HTMLDivElement
  private readonly renderer: WebGLRenderer
  private readonly cameraRig: CameraRig
  private readonly sceneObjects = createSceneObjects()
  private readonly input = new InputController()
  private readonly rules = new MatchRules()
  private readonly ball = new BallSystem()
  private readonly ai = new AiController()
  private readonly clock = new Clock()

  private readonly scoreServerEl: HTMLSpanElement
  private readonly scoreMainEl: HTMLHeadingElement
  private readonly scoreDetailEl: HTMLParagraphElement
  private readonly statusEl: HTMLParagraphElement
  private readonly feedbackEl: HTMLParagraphElement
  private readonly shotHintEl: HTMLDivElement
  private readonly recentMatchesEl: HTMLUListElement
  private readonly titleEl: HTMLParagraphElement

  private readonly players: Record<PlayerId, PlayerState> = {
    player: {
      id: 'player',
      position: new Vector3(0, 0, 9.6),
      velocity: new Vector2(),
      facing: 0,
      hitFlash: 0,
      swingTimer: 0,
      homeAnchor: new Vector3(0, 0, 9.6),
    },
    ai: {
      id: 'ai',
      position: new Vector3(0, 0, -9.6),
      velocity: new Vector2(),
      facing: Math.PI,
      hitFlash: 0,
      swingTimer: 0,
      homeAnchor: new Vector3(0, 0, -9.6),
    },
  }

  private recentMatches: MatchSummary[] = []
  private feedback = 'Work the point. Topspin is safest. Flat is quickest.'
  private serveTossTimer = 0
  private serveDelay = 0.55
  private pendingServeShot: ShotType = 'flat'
  private pendingServeAim = new Vector2(0, -1)
  private matchStartedAt = performance.now()
  private storedWinner: PlayerId | null = null
  private destroyed = false

  constructor(root: HTMLElement) {
    this.root = root
    this.root.innerHTML = `
      <div class="app-shell">
        <aside class="hud-column">
          <div class="panel masthead">
            <p class="eyebrow">Topspin Court Prototype</p>
            <h1>Readable tennis, not pretty tennis</h1>
            <p id="hud-title" class="panel-copy"></p>
          </div>
          <div class="panel score-panel">
            <span id="score-server" class="score-server"></span>
            <h2 id="score-main" class="score-main"></h2>
            <p id="score-detail" class="panel-copy"></p>
          </div>
          <div class="panel status-panel">
            <p id="status-line" class="status-line"></p>
            <p id="feedback-line" class="panel-copy"></p>
          </div>
          <div class="panel controls-panel">
            <h2>Controls</h2>
            <ul class="control-list">
              ${CONTROL_HINTS.map((item) => `<li>${item}</li>`).join('')}
            </ul>
          </div>
        </aside>
        <main class="stage-column">
          <div id="stage" class="stage"></div>
          <div id="shot-hint" class="shot-hint"></div>
        </main>
        <aside class="hud-column">
          <div class="panel recent-panel">
            <h2>Recent local matches</h2>
            <p class="panel-copy">Saved through the local Cloudflare worker so you can keep checking results later.</p>
            <ul id="recent-matches" class="recent-list"></ul>
          </div>
        </aside>
      </div>
    `

    this.stage = this.root.querySelector<HTMLDivElement>('#stage')!
    this.scoreServerEl = this.root.querySelector<HTMLSpanElement>('#score-server')!
    this.scoreMainEl = this.root.querySelector<HTMLHeadingElement>('#score-main')!
    this.scoreDetailEl = this.root.querySelector<HTMLParagraphElement>('#score-detail')!
    this.statusEl = this.root.querySelector<HTMLParagraphElement>('#status-line')!
    this.feedbackEl = this.root.querySelector<HTMLParagraphElement>('#feedback-line')!
    this.shotHintEl = this.root.querySelector<HTMLDivElement>('#shot-hint')!
    this.recentMatchesEl = this.root.querySelector<HTMLUListElement>('#recent-matches')!
    this.titleEl = this.root.querySelector<HTMLParagraphElement>('#hud-title')!

    this.renderer = new WebGLRenderer({ antialias: true, alpha: false })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.stage.appendChild(this.renderer.domElement)

    this.cameraRig = new CameraRig(1)
    this.resize()
    window.addEventListener('resize', this.resize)

    this.input.attach()
    this.preparePoint()
    this.syncScene()
    this.renderHud()
    this.loadRecentMatches()
    this.exposeDebug()

    this.clock.start()
    this.frame()
  }

  destroy(): void {
    this.destroyed = true
    this.input.detach()
    window.removeEventListener('resize', this.resize)
    this.renderer.dispose()
    delete window.__tennisDebug
  }

  private readonly resize = () => {
    const { clientWidth, clientHeight } = this.stage
    const safeWidth = Math.max(clientWidth, 320)
    const safeHeight = Math.max(clientHeight, 320)
    this.renderer.setSize(safeWidth, safeHeight)
    this.cameraRig.resize(safeWidth / safeHeight)
  }

  private readonly frame = () => {
    if (this.destroyed) {
      return
    }

    const dt = Math.min(this.clock.getDelta(), 1 / 30)
    this.update(dt)
    this.syncScene()
    this.renderHud()
    this.renderer.render(this.sceneObjects.scene, this.cameraRig.camera)
    requestAnimationFrame(this.frame)
  }

  private update(dt: number): void {
    this.input.update(dt)

    if (this.input.consumeRestartRequest()) {
      this.restartGame()
    }

    if (this.input.consumeToggleServerRequest() && this.rules.toggleStartingServer()) {
      this.feedback = 'Starting server changed.'
      this.preparePoint()
    }

    for (const player of Object.values(this.players)) {
      player.hitFlash = Math.max(0, player.hitFlash - dt * 3.2)
      player.swingTimer = Math.max(0, player.swingTimer - dt * 4)
    }

    if (this.rules.update(dt)) {
      this.preparePoint()
    }

    const playerIntent = this.input.getIntent()
    const aiIntent = this.ai.update(this.players.ai, this.players.player, this.ball.state)

    switch (this.rules.getRallyState()) {
      case 'preServe':
        this.updatePreServe(dt, playerIntent, aiIntent)
        break
      case 'serveToss':
        this.updateServeToss(dt)
        break
      case 'live':
        this.updateLiveRally(dt, playerIntent, aiIntent)
        break
      case 'pointOver':
        this.updatePointOver(dt)
        break
    }

    const ballPosition = this.ball.state.position
    this.cameraRig.update(this.players.player.position, ballPosition, this.ball.state.active)
  }

  private updatePreServe(dt: number, playerIntent: PlayerIntent, aiIntent: PlayerIntent): void {
    const server = this.rules.getServer()
    const receiver = otherPlayer(server)

    this.players[server].position.lerp(this.getServePosition(server), 0.24)
    this.players[server].velocity.multiplyScalar(0.1)

    if (receiver === 'player') {
      this.applyMovement(this.players.player, playerIntent.move, dt, false)
    } else {
      this.applyMovement(this.players.ai, aiIntent.move, dt, true)
    }

    this.ball.resetForServe(server, this.rules.getServeSide(), this.players)

    if (server === 'player' && playerIntent.shotType) {
      this.pendingServeShot = playerIntent.shotType
      this.pendingServeAim.copy(playerIntent.aim)
      this.beginServeToss()
      this.input.clearShotQueue()
      return
    }

    if (server === 'ai') {
      this.serveDelay -= dt
      if (this.serveDelay <= 0) {
        this.pendingServeShot = this.rules.getServeSide() === 'deuce' ? 'flat' : 'topspin'
        this.pendingServeAim.set(this.rules.getServeSide() === 'deuce' ? 0.45 : -0.45, 1)
        this.beginServeToss()
      }
    }
  }

  private updateServeToss(dt: number): void {
    const server = this.rules.getServer()
    this.serveTossTimer += dt
    const progress = Math.min(this.serveTossTimer / 0.42, 1)
    this.ball.resetForServe(server, this.rules.getServeSide(), this.players, progress)

    if (progress < 1) {
      return
    }

    serveAim.copy(this.pendingServeAim)
    this.ball.launchServe(server, this.rules.getServeSide(), this.pendingServeShot, serveAim)
    this.rules.beginLiveRally()
    this.feedback = `${server === 'player' ? 'You' : 'AI'} open with ${SHOT_LABELS[this.pendingServeShot].toLowerCase()}.`
  }

  private updateLiveRally(dt: number, playerIntent: PlayerIntent, aiIntent: PlayerIntent): void {
    this.applyMovement(this.players.player, playerIntent.move, dt, false)
    this.applyMovement(this.players.ai, aiIntent.move, dt, true)

    if (playerIntent.shotType) {
      const contact = this.ball.tryHit('player', playerIntent.shotType, playerIntent.aim, this.players)
      if (contact) {
        this.handleContact('player', contact)
        this.input.clearShotQueue()
      }
    }

    if (aiIntent.shotType) {
      const contact = this.ball.tryHit('ai', aiIntent.shotType, aiIntent.aim, this.players)
      if (contact) {
        this.handleContact('ai', contact)
      }
    }

    const outcome = this.ball.update(dt, this.rules.getServeSide())
    if (outcome) {
      this.handleOutcome(outcome)
    }
  }

  private updatePointOver(dt: number): void {
    for (const player of Object.values(this.players)) {
      player.velocity.lerp(new Vector2(), Math.min(1, dt * 8))
    }
    this.ball.state.active = false

    const winner = this.rules.getScoreState().winner
    if (winner && this.storedWinner !== winner) {
      this.storedWinner = winner
      void this.persistMatch(winner)
    }
  }

  private applyMovement(player: PlayerState, intent: Vector2, dt: number, aiControlled: boolean): void {
    const maxSpeed = aiControlled ? 6.3 : PLAYER_TUNING.maxSpeed
    const acceleration = aiControlled ? 22 : PLAYER_TUNING.acceleration
    const damping = aiControlled ? 9 : PLAYER_TUNING.damping

    if (intent.lengthSq() > 0.0001) {
      const desiredVelocity = intent.clone().multiplyScalar(maxSpeed)
      player.velocity.lerp(desiredVelocity, Math.min(1, dt * acceleration))
    } else {
      player.velocity.lerp(new Vector2(), Math.min(1, dt * damping))
    }

    player.position.x += player.velocity.x * dt
    player.position.z += player.velocity.y * dt
    clampPlayerPosition(player)

    if (this.ball.state.receiver === player.id && this.ball.state.active) {
      const lookX = this.ball.state.position.x - player.position.x
      const lookZ = this.ball.state.position.z - player.position.z
      player.facing = Math.atan2(lookX, -lookZ)
      return
    }

    if (intent.lengthSq() > 0.001) {
      player.facing = Math.atan2(intent.x, -intent.y)
      return
    }

    player.facing = player.id === 'player' ? 0 : Math.PI
  }

  private handleContact(hitter: PlayerId, contact: BallContactResult): void {
    this.players[hitter].hitFlash = 1
    this.players[hitter].swingTimer = 1
    this.feedback = `${
      hitter === 'player' ? 'You' : 'AI'
    } send a ${contact.quality} ${SHOT_LABELS[contact.shotType].toLowerCase()}.`
  }

  private handleOutcome(outcome: PointOutcome): void {
    if (outcome.type === 'validServe') {
      this.feedback = 'Serve in. Build the point.'
      return
    }

    if (outcome.type === 'fault') {
      this.ball.state.active = false
      this.rules.registerServeFault()
      if (this.rules.getRallyState() === 'preServe') {
        this.feedback = outcome.reason
        this.preparePoint()
      } else {
        this.feedback = 'Double fault gifts the point.'
      }
      return
    }

    if (outcome.winner) {
      this.ball.state.active = false
      this.rules.awardPoint(outcome.winner, outcome.reason)
      this.feedback = outcome.reason
    }
  }

  private beginServeToss(): void {
    this.serveDelay = 0.55
    this.serveTossTimer = 0
    this.rules.beginServeToss()
  }

  private getServePosition(player: PlayerId): Vector3 {
    const side = this.rules.getServeSide()
    const x = side === 'deuce' ? 2.25 : -2.25
    if (player === 'player') {
      return new Vector3(x, 0, COURT.halfLength - 1.25)
    }
    return new Vector3(-x, 0, -COURT.halfLength + 1.25)
  }

  private getReturnPosition(player: PlayerId): Vector3 {
    if (player === 'player') {
      return new Vector3(0, 0, COURT.halfLength - 3.6)
    }
    return new Vector3(0, 0, -COURT.halfLength + 3.6)
  }

  private preparePoint(): void {
    const server = this.rules.getServer()
    const receiver = otherPlayer(server)

    this.players[server].position.copy(this.getServePosition(server))
    this.players[server].homeAnchor.copy(this.players[server].position)
    this.players[server].velocity.set(0, 0)

    this.players[receiver].position.copy(this.getReturnPosition(receiver))
    this.players[receiver].homeAnchor.copy(this.players[receiver].position)
    this.players[receiver].velocity.set(0, 0)

    this.players.player.facing = 0
    this.players.ai.facing = Math.PI
    this.ball.resetForServe(server, this.rules.getServeSide(), this.players)
    this.serveDelay = server === 'ai' ? 0.75 : 0.55
    this.serveTossTimer = 0
  }

  private restartGame(): void {
    this.rules.restartGame()
    this.feedback = 'Fresh game. Play the server and attack short balls.'
    this.matchStartedAt = performance.now()
    this.storedWinner = null
    this.preparePoint()
  }

  private async loadRecentMatches(): Promise<void> {
    try {
      this.recentMatches = await fetchRecentMatches()
    } catch {
      this.recentMatches = []
      this.feedback = 'Frontend is running. Start the Cloudflare worker to save match history locally.'
    }
  }

  private async persistMatch(winner: PlayerId): Promise<void> {
    const score = this.rules.getScoreState()
    try {
      await saveMatch({
        winner,
        playerPoints: score.playerPoints,
        aiPoints: score.aiPoints,
        server: score.server,
        durationSeconds: Math.max(1, Math.round((performance.now() - this.matchStartedAt) / 1000)),
        summary: `${winner === 'player' ? 'Player' : 'AI'} won ${score.playerPoints}-${score.aiPoints}.`,
      })
      this.feedback = 'Game finished and saved to the local match log.'
      await this.loadRecentMatches()
    } catch {
      this.feedback = 'Game finished, but the local worker was unavailable so the match log was not saved.'
    }
  }

  private syncScene(): void {
    updatePlayerVisual(
      this.sceneObjects.playerVisual,
      this.players.player.position,
      this.players.player.facing,
      this.players.player.hitFlash,
    )
    updatePlayerVisual(
      this.sceneObjects.aiVisual,
      this.players.ai.position,
      this.players.ai.facing,
      this.players.ai.hitFlash,
    )

    this.sceneObjects.ball.position.copy(this.ball.state.position)
    this.sceneObjects.ball.visible = true

    this.sceneObjects.ballShadow.position.set(
      this.ball.state.position.x,
      0.015,
      this.ball.state.position.z,
    )
    const shadowScale = MathUtils.clamp(1.25 - this.ball.state.position.y * 0.12, 0.45, 1)
    this.sceneObjects.ballShadow.scale.setScalar(shadowScale)
    this.sceneObjects.ballShadow.visible = true

    if (this.ball.state.predictedLanding && this.rules.getRallyState() !== 'preServe') {
      this.sceneObjects.landingMarker.visible = true
      this.sceneObjects.landingMarker.position.set(
        this.ball.state.predictedLanding.x,
        0.02,
        this.ball.state.predictedLanding.z,
      )
      const pulse = 1 + Math.sin(performance.now() * 0.012) * 0.08
      this.sceneObjects.landingMarker.scale.setScalar(pulse)
    } else {
      this.sceneObjects.landingMarker.visible = false
    }
  }

  private renderHud(): void {
    const snapshot = this.getSnapshot()
    const score = snapshot.score

    this.titleEl.textContent =
      score.winner === 'player'
        ? 'You closed the game. Restart with R or switch the opening server with C before the first ball.'
        : score.winner === 'ai'
          ? 'The AI took the game. Restart with R and push the first forehand earlier.'
          : 'Court-level camera, simple bodies, strong mechanics.'

    this.scoreServerEl.textContent = `Server: ${score.server === 'player' ? 'You' : 'AI'}`
    this.scoreMainEl.textContent = `${score.playerLabel}  :  ${score.aiLabel}`
    this.scoreDetailEl.textContent = score.isDeuce
      ? 'Deuce'
      : score.advantage
        ? `Advantage ${score.advantage === 'player' ? 'you' : 'AI'}`
        : score.winner
          ? `${score.winner === 'player' ? 'You' : 'AI'} won the game`
          : `Faults on this point: ${score.faults}`

    this.statusEl.textContent = snapshot.status
    this.feedbackEl.textContent = snapshot.feedback
    this.shotHintEl.textContent = snapshot.shotHint

    if (snapshot.recentMatches.length === 0) {
      this.recentMatchesEl.innerHTML = '<li>No saved matches yet.</li>'
      return
    }

    this.recentMatchesEl.innerHTML = snapshot.recentMatches
      .map(
        (match) => `
          <li>
            <strong>${match.winner === 'player' ? 'Player' : 'AI'} win</strong>
            <span>${match.playerPoints}-${match.aiPoints} | server: ${match.server}</span>
          </li>
        `,
      )
      .join('')
  }

  private getSnapshot(): HudSnapshot {
    const score = this.rules.getScoreState()
    return {
      score,
      rallyState: this.rules.getRallyState(),
      status: this.rules.getStatus(),
      feedback: this.feedback,
      controls: CONTROL_HINTS,
      shotHint:
        this.rules.getRallyState() === 'preServe'
          ? 'Press J, K, or L to start the serve toss.'
          : 'Ball shadow and landing ring show the next bounce.',
      recentMatches: this.recentMatches.slice(0, 5),
    }
  }

  private exposeDebug(): void {
    window.__tennisDebug = {
      getSnapshot: () => this.getSnapshot(),
      forcePoint: (winner: PlayerId) => {
        this.rules.awardPoint(winner, 'Debug point.')
      },
      restart: () => this.restartGame(),
    }
  }
}
