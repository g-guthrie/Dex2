import { PerspectiveCamera, Vector3 } from 'three'

import { CAMERA_TUNING } from './constants'

const desiredPosition = new Vector3()
const desiredTarget = new Vector3()

export class CameraRig {
  readonly camera: PerspectiveCamera
  private readonly target = new Vector3(0, 1.1, 0)

  constructor(aspect: number) {
    this.camera = new PerspectiveCamera(42, aspect, 0.1, 140)
    this.camera.position.set(0, CAMERA_TUNING.height, CAMERA_TUNING.distance)
    this.camera.lookAt(this.target)
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect
    this.camera.updateProjectionMatrix()
  }

  update(playerPosition: Vector3, ballPosition: Vector3, ballActive: boolean): void {
    const focusZ = ballActive ? ballPosition.z * 0.16 - 0.9 : -1.2
    const focusX = playerPosition.x * 0.45 + (ballActive ? ballPosition.x * 0.25 : 0)

    desiredTarget.set(focusX, 1.2, focusZ)
    this.target.lerp(desiredTarget, CAMERA_TUNING.targetSmoothing)

    desiredPosition.set(
      this.target.x * 0.92,
      CAMERA_TUNING.height + (ballActive ? Math.min(ballPosition.y * 0.18, 0.6) : 0),
      CAMERA_TUNING.distance,
    )

    this.camera.position.lerp(desiredPosition, CAMERA_TUNING.smoothing)
    this.camera.lookAt(this.target)
  }
}
