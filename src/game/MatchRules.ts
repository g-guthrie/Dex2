import type { PlayerId, RallyState, ScoreState, ServeSide } from './types'

const SCORE_LABELS = ['0', '15', '30', '40']

function otherPlayer(player: PlayerId): PlayerId {
  return player === 'player' ? 'ai' : 'player'
}

function totalPoints(score: ScoreState): number {
  return score.playerPoints + score.aiPoints
}

export class MatchRules {
  private score: ScoreState
  private status = ''
  private pointDelay = 0
  private nextGameServer: PlayerId = 'ai'
  private rallyState: RallyState = 'preServe'

  constructor() {
    this.score = this.createFreshScore('player')
    this.status = this.describeServe()
  }

  private createFreshScore(server: PlayerId): ScoreState {
    return {
      server,
      serveSide: 'deuce',
      playerPoints: 0,
      aiPoints: 0,
      playerLabel: '0',
      aiLabel: '0',
      faults: 0,
      isDeuce: false,
      advantage: null,
      winner: null,
    }
  }

  private updateServeSide(): void {
    this.score.serveSide = totalPoints(this.score) % 2 === 0 ? 'deuce' : 'ad'
  }

  private updateScoreLabels(): void {
    const { playerPoints, aiPoints } = this.score

    if (playerPoints >= 3 && aiPoints >= 3) {
      if (playerPoints === aiPoints) {
        this.score.playerLabel = '40'
        this.score.aiLabel = '40'
        this.score.isDeuce = true
        this.score.advantage = null
        return
      }

      this.score.playerLabel = '40'
      this.score.aiLabel = '40'
      this.score.isDeuce = false
      this.score.advantage = playerPoints > aiPoints ? 'player' : 'ai'
      return
    }

    this.score.playerLabel = SCORE_LABELS[playerPoints] ?? '40'
    this.score.aiLabel = SCORE_LABELS[aiPoints] ?? '40'
    this.score.isDeuce = false
    this.score.advantage = null
  }

  private describeServe(): string {
    const serverLabel = this.score.server === 'player' ? 'You' : 'AI'
    return `${serverLabel} serve from the ${this.score.serveSide} court`
  }

  getScoreState(): ScoreState {
    return { ...this.score }
  }

  getRallyState(): RallyState {
    return this.rallyState
  }

  getStatus(): string {
    return this.status
  }

  getServer(): PlayerId {
    return this.score.server
  }

  getReceiver(): PlayerId {
    return otherPlayer(this.score.server)
  }

  getServeSide(): ServeSide {
    return this.score.serveSide
  }

  setStatus(status: string): void {
    this.status = status
  }

  beginServeToss(): void {
    this.rallyState = 'serveToss'
  }

  beginLiveRally(): void {
    this.rallyState = 'live'
    this.status = 'Ball in play'
  }

  registerServeFault(): void {
    this.score.faults += 1
    this.rallyState = 'preServe'
    if (this.score.faults === 1) {
      this.status = 'Fault. Second serve.'
      return
    }

    this.awardPoint(otherPlayer(this.score.server), 'Double fault.')
  }

  resetForServeRetry(): void {
    this.rallyState = 'preServe'
    this.status = this.describeServe()
  }

  awardPoint(winner: PlayerId, reason: string): void {
    if (winner === 'player') {
      this.score.playerPoints += 1
    } else {
      this.score.aiPoints += 1
    }

    this.score.faults = 0
    this.updateScoreLabels()

    if (this.isGameWon()) {
      this.score.winner = winner
      this.rallyState = 'pointOver'
      this.status = `${reason} ${winner === 'player' ? 'You win the game.' : 'AI wins the game.'}`
      return
    }

    this.rallyState = 'pointOver'
    this.pointDelay = 1.4
    this.updateServeSide()
    this.status = `${reason} Next point: ${this.describeServe()}`
  }

  private isGameWon(): boolean {
    const { playerPoints, aiPoints } = this.score
    if (playerPoints >= 4 || aiPoints >= 4) {
      return Math.abs(playerPoints - aiPoints) >= 2
    }
    return false
  }

  update(dt: number): boolean {
    if (this.rallyState !== 'pointOver' || this.score.winner) {
      return false
    }

    this.pointDelay -= dt
    if (this.pointDelay > 0) {
      return false
    }

    this.rallyState = 'preServe'
    this.updateServeSide()
    this.status = this.describeServe()
    return true
  }

  restartGame(): void {
    const server = this.nextGameServer
    this.nextGameServer = otherPlayer(this.nextGameServer)
    this.score = this.createFreshScore(server)
    this.rallyState = 'preServe'
    this.status = this.describeServe()
  }

  toggleStartingServer(): boolean {
    if (totalPoints(this.score) > 0 || this.rallyState !== 'preServe') {
      return false
    }

    this.score.server = otherPlayer(this.score.server)
    this.status = this.describeServe()
    return true
  }
}
