import RealityKit
import UIKit
import Combine
import simd

enum SimbaMood: String {
    case idle, play, sleep, curious, stretch

    init(raw: String) {
        self = SimbaMood(rawValue: raw) ?? .idle
    }
}

/// Живой Симба в AR: billboard-спрайт с настроением, блужданием и сменой поз.
@MainActor
final class LivingSimba {
    let anchor: AnchorEntity
    private let billboard: ModelEntity
    private let shadow: ModelEntity
    private var pose: SimbaPose
    private var mood: SimbaMood
    private var poseTimer: AnyCancellable?
    private var motionTimer: AnyCancellable?
    private var phase: Float = Float.random(in: 0...6)
    private var basePosition: SIMD3<Float>
    private var targetPosition: SIMD3<Float>
    private var localYaw: Float = 0

    var onTapped: ((SimbaPose) -> Void)?
    var currentPose: SimbaPose { pose }
    var worldPosition: SIMD3<Float> { anchor.position(relativeTo: nil) }

    init(pose: SimbaPose, position: SIMD3<Float>) {
        self.pose = pose
        self.mood = SimbaMood(raw: pose.mood)
        self.basePosition = position
        self.targetPosition = position

        anchor = AnchorEntity(world: position)
        anchor.name = "simba-anchor-\(pose.id)"

        let mesh = MeshResource.generatePlane(width: 0.45, height: 0.45)
        let material = Self.makeSpriteMaterial(pose: pose)
        billboard = ModelEntity(mesh: mesh, materials: [material])
        billboard.position = SIMD3(0, 0.24, 0)
        billboard.name = "simba-\(pose.id)"
        // Plane faces +Z by default; flip so the photo faces the camera when yawed.
        billboard.orientation = simd_quatf(angle: .pi, axis: SIMD3(0, 1, 0))
        billboard.generateCollisionShapes(recursive: false)

        let shadowMesh = MeshResource.generatePlane(width: 0.3, depth: 0.16)
        let shadowMat = UnlitMaterial(color: UIColor.black.withAlphaComponent(0.3))
        shadow = ModelEntity(mesh: shadowMesh, materials: [shadowMat])
        shadow.position = SIMD3(0, 0.004, 0)

        anchor.addChild(shadow)
        anchor.addChild(billboard)
        startLiving()
    }

    func handleTap() {
        onTapped?(pose)
    }

    func faceCamera(at cameraPosition: SIMD3<Float>) {
        let pos = worldPosition
        let dx = cameraPosition.x - pos.x
        let dz = cameraPosition.z - pos.z
        guard abs(dx) + abs(dz) > 0.001 else { return }
        // Yaw only — keep shadow flat on the floor.
        localYaw = atan2(dx, dz)
        anchor.orientation = simd_quatf(angle: localYaw, axis: SIMD3(0, 1, 0))
    }

    func callToward(_ worldPoint: SIMD3<Float>) {
        mood = .play
        targetPosition = SIMD3(
            worldPoint.x + Float.random(in: -0.12...0.12),
            basePosition.y,
            worldPoint.z + Float.random(in: -0.12...0.12)
        )
    }

    func play() {
        mood = .play
        phase = 0
    }

    func place(on position: SIMD3<Float>) {
        basePosition = position
        targetPosition = position
        anchor.position = position
    }

    private func startLiving() {
        poseTimer = Timer.publish(every: Double.random(in: 5.5...9.5), on: .main, in: .common)
            .autoconnect()
            .sink { [weak self] _ in self?.swapRandomPose() }

        motionTimer = Timer.publish(every: 1.0 / 30.0, on: .main, in: .common)
            .autoconnect()
            .sink { [weak self] _ in self?.tick() }
    }

    private func tick() {
        phase += mood == .play ? 0.3 : 0.12

        let toTarget = targetPosition - anchor.position
        let dist = length(SIMD3(toTarget.x, 0, toTarget.z))
        let speed: Float
        switch mood {
        case .play: speed = 0.62
        case .sleep: speed = 0.06
        default: speed = 0.24
        }

        if dist > 0.05 {
            let dir = normalize(SIMD3(toTarget.x, 0, toTarget.z))
            let step = dir * min(speed / 30.0, dist)
            anchor.position += step
        } else if mood != .sleep {
            let angle = Float.random(in: 0...(2 * .pi))
            let radius = Float.random(in: 0.3...1.2)
            targetPosition = basePosition + SIMD3(cos(angle) * radius, 0, sin(angle) * radius)
        }

        let bob: Float
        let scale: Float
        switch mood {
        case .play:
            bob = abs(sin(phase)) * 0.07
            scale = 1.0 + abs(sin(phase * 1.5)) * 0.09
        case .sleep:
            bob = sin(phase * 0.45) * 0.01
            scale = 0.97 + sin(phase * 0.45) * 0.02
        case .curious:
            bob = sin(phase) * 0.025
            scale = 1.03
        case .stretch:
            bob = 0.012
            billboard.scale = SIMD3(1.1 + sin(phase) * 0.05, 0.9 - sin(phase) * 0.035, 1)
            billboard.position.y = 0.24 + bob
            shadow.scale = SIMD3(1.05, 1, 0.9)
            return
        case .idle:
            bob = sin(phase) * 0.02
            scale = 1.0 + sin(phase) * 0.025
        }

        billboard.position.y = 0.24 + bob
        billboard.scale = SIMD3(repeating: scale)
        // Keep photo upright relative to flipped plane
        let tilt: Float = mood == .curious ? sin(phase) * 0.15 : sin(phase * 0.35) * 0.05
        billboard.orientation = simd_quatf(angle: .pi, axis: SIMD3(0, 1, 0))
            * simd_quatf(angle: tilt, axis: SIMD3(0, 0, 1))
        let shadowPulse = mood == .play ? 0.75 + abs(sin(phase)) * 0.2 : 0.95
        shadow.scale = SIMD3(shadowPulse, 1, shadowPulse)
    }

    private func swapRandomPose() {
        guard let next = PoseCatalog.all.randomElement() else { return }
        pose = next
        mood = SimbaMood(raw: next.mood)
        billboard.name = "simba-\(pose.id)"
        applyPoseTexture()
        billboard.scale = SIMD3(repeating: 0.72)
        var transform = billboard.transform
        transform.scale = SIMD3(repeating: 1)
        billboard.move(to: transform, relativeTo: billboard.parent, duration: 0.32)
    }

    private func applyPoseTexture() {
        billboard.model?.materials = [Self.makeSpriteMaterial(pose: pose)]
    }

    private static func makeSpriteMaterial(pose: SimbaPose) -> UnlitMaterial {
        var material = UnlitMaterial()
        // Soft-edged PNG sprites need transparent blending.
        material.blending = .transparent(opacity: .init(scale: 1.0))
        if let cg = loadSprite(named: pose.spriteAsset) ?? loadBundlePNG(pose: pose),
           let tex = try? TextureResource.generate(from: cg, options: .init(semantic: .color)) {
            material.color = .init(tint: .white, texture: .init(tex))
        } else {
            material.color = .init(tint: UIColor(red: 0.89, green: 0.60, blue: 0.29, alpha: 0.92))
        }
        return material
    }

    private static func loadSprite(named name: String) -> CGImage? {
        UIImage(named: name)?.cgImage
    }

    private static func loadBundlePNG(pose: SimbaPose) -> CGImage? {
        let url = Bundle.main.url(forResource: pose.assetName, withExtension: "png", subdirectory: "Poses")
            ?? Bundle.main.url(forResource: pose.assetName, withExtension: "png")
        guard let url else { return nil }
        return UIImage(contentsOfFile: url.path)?.cgImage
    }

    func remove() {
        poseTimer?.cancel()
        motionTimer?.cancel()
        anchor.removeFromParent()
    }
}
