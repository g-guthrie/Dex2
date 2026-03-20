import {
  AmbientLight,
  BoxGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  PlaneGeometry,
  RingGeometry,
  Scene,
  ShadowMaterial,
  SphereGeometry,
  Vector3,
  WireframeGeometry,
} from 'three'

export interface PlayerVisual {
  root: Group
  body: Mesh
  accent: Mesh
}

export interface SceneObjects {
  scene: Scene
  playerVisual: PlayerVisual
  aiVisual: PlayerVisual
  ball: Mesh
  ballShadow: Mesh
  landingMarker: Mesh
}

function createPlayerVisual(bodyColor: string, accentColor: string): PlayerVisual {
  const root = new Group()
  const body = new Mesh(
    new CylinderGeometry(0.45, 0.52, 1.35, 10),
    new MeshPhysicalMaterial({
      color: new Color(bodyColor),
      roughness: 0.55,
      metalness: 0.05,
      clearcoat: 0.15,
    }),
  )
  body.position.y = 0.85

  const head = new Mesh(
    new SphereGeometry(0.22, 16, 16),
    new MeshPhysicalMaterial({
      color: new Color('#f5d0a1'),
      roughness: 0.72,
    }),
  )
  head.position.y = 1.7

  const accent = new Mesh(
    new ConeGeometry(0.18, 0.52, 12),
    new MeshBasicMaterial({ color: accentColor }),
  )
  accent.rotation.x = Math.PI / 2
  accent.position.set(0, 1.05, -0.72)

  const racket = new Mesh(
    new RingGeometry(0.18, 0.28, 24),
    new MeshBasicMaterial({
      color: '#f6f5f1',
      side: DoubleSide,
      transparent: true,
      opacity: 0.9,
    }),
  )
  racket.position.set(0.48, 1.18, -0.08)
  racket.rotation.y = MathUtils.degToRad(12)

  root.add(body, head, accent, racket)
  return { root, body, accent }
}

function addCourt(scene: Scene): void {
  scene.background = new Color('#c9d6d1')

  const floor = new Mesh(
    new PlaneGeometry(54, 54),
    new MeshPhysicalMaterial({
      color: new Color('#6a8574'),
      roughness: 0.92,
      metalness: 0.02,
    }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.02
  scene.add(floor)

  const court = new Mesh(
    new PlaneGeometry(10.97, 25.2),
    new MeshPhysicalMaterial({
      color: new Color('#2d6a4f'),
      roughness: 0.84,
      metalness: 0.03,
      clearcoat: 0.08,
    }),
  )
  court.rotation.x = -Math.PI / 2
  scene.add(court)

  const lineGeometry = new WireframeGeometry(new BoxGeometry(8.23, 0.02, 23.77))
  const lineMaterial = new LineBasicMaterial({ color: '#f7f4dd' })
  const singlesOutline = new LineSegments(lineGeometry, lineMaterial)
  singlesOutline.position.y = 0.011
  scene.add(singlesOutline)

  const stripeMaterial = new MeshBasicMaterial({ color: '#f7f4dd', side: DoubleSide })
  const lineWidth = 0.06

  const serviceLine = new Mesh(new PlaneGeometry(8.23, lineWidth), stripeMaterial)
  serviceLine.rotation.x = -Math.PI / 2
  serviceLine.position.set(0, 0.012, 6.4)
  scene.add(serviceLine)

  const mirrorServiceLine = serviceLine.clone()
  mirrorServiceLine.position.z = -6.4
  scene.add(mirrorServiceLine)

  const centerServiceLine = new Mesh(new PlaneGeometry(lineWidth, 12.8), stripeMaterial)
  centerServiceLine.rotation.x = -Math.PI / 2
  centerServiceLine.position.set(0, 0.012, 0)
  scene.add(centerServiceLine)

  const netBand = new Mesh(
    new BoxGeometry(8.45, 0.07, 0.1),
    new MeshBasicMaterial({ color: '#f5f1d5' }),
  )
  netBand.position.set(0, 0.92, 0)
  scene.add(netBand)

  const netPosts = new Mesh(
    new BoxGeometry(0.08, 1.15, 0.08),
    new MeshBasicMaterial({ color: '#433d38' }),
  )
  netPosts.position.set(4.3, 0.58, 0)
  scene.add(netPosts)

  const mirrorPost = netPosts.clone()
  mirrorPost.position.x = -4.3
  scene.add(mirrorPost)

  const netMesh = new Mesh(
    new PlaneGeometry(8.35, 0.84, 20, 8),
    new MeshBasicMaterial({
      color: '#f1ede2',
      wireframe: true,
      transparent: true,
      opacity: 0.28,
    }),
  )
  netMesh.position.set(0, 0.46, 0)
  scene.add(netMesh)
}

export function createSceneObjects(): SceneObjects {
  const scene = new Scene()
  addCourt(scene)

  const ambient = new AmbientLight('#fff9e8', 1.65)
  scene.add(ambient)

  const sun = new DirectionalLight('#fff1d6', 2.8)
  sun.position.set(-8, 18, 10)
  scene.add(sun)

  const rim = new DirectionalLight('#d0f4ff', 0.55)
  rim.position.set(10, 7, -12)
  scene.add(rim)

  const playerVisual = createPlayerVisual('#0e4f81', '#ffd166')
  playerVisual.root.position.set(0, 0, 9.6)
  scene.add(playerVisual.root)

  const aiVisual = createPlayerVisual('#5c2b77', '#ff8fab')
  aiVisual.root.position.set(0, 0, -9.6)
  aiVisual.root.rotation.y = Math.PI
  scene.add(aiVisual.root)

  const ball = new Mesh(
    new SphereGeometry(0.18, 18, 18),
    new MeshPhysicalMaterial({
      color: '#f7ff7a',
      emissive: new Color('#d8ec45'),
      emissiveIntensity: 0.45,
      roughness: 0.56,
    }),
  )
  ball.position.set(0, 1, 0)
  scene.add(ball)

  const ballShadow = new Mesh(
    new CircleGeometry(0.24, 24),
    new ShadowMaterial({
      color: '#09130d',
      opacity: 0.26,
    }),
  )
  ballShadow.rotation.x = -Math.PI / 2
  ballShadow.position.set(0, 0.01, 0)
  scene.add(ballShadow)

  const landingMarker = new Mesh(
    new RingGeometry(0.18, 0.34, 32),
    new MeshBasicMaterial({
      color: '#ffb703',
      side: DoubleSide,
      transparent: true,
      opacity: 0.65,
    }),
  )
  landingMarker.rotation.x = -Math.PI / 2
  landingMarker.visible = false
  scene.add(landingMarker)

  return {
    scene,
    playerVisual,
    aiVisual,
    ball,
    ballShadow,
    landingMarker,
  }
}

export function updatePlayerVisual(
  visual: PlayerVisual,
  position: Vector3,
  facing: number,
  hitFlash: number,
): void {
  visual.root.position.copy(position)
  visual.root.rotation.y = facing
  visual.body.scale.y = 1 + hitFlash * 0.06
  visual.accent.scale.setScalar(1 + hitFlash * 0.25)
}
