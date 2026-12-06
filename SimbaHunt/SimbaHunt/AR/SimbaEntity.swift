import RealityKit
import UIKit
import Combine

enum SimbaMood: String {
    case idle, play, sleep, curious, stretch

    init(raw: String) {
        self = SimbaMood(rawValue: raw) ?? .idle
    }
}

@MainActor
final class LivingSimba {
    let anchor: AnchorEntity
    private let billboard: ModelEntity
    private var pose: SimbaPose
    private var mood: SimbaMood
    private var cancellables = Set<AnyCancellable>()
    private var poseTimer: AnyCancellable?
    private var motionTimer: AnyCancellable?
    private var phase: Float = Float.random(in: 0...6)
    private var basePosition: SIMD3<Float>
    private var targetPosition: SIMD3<Float>
    var onTapped: ((SimbaPose) -> Void)?

    var currentPose: SimbaPose { pose }

    init(pose: SimbaPose, position: SIMD3<Float>) {
        self.pose = pose
        self.mood = SimbaMood(raw: pose.mood)
        self.basePosition = position
        self.targetPosition = position

        anchor = AnchorEntity(world: position)

        let mesh = MeshResource.generatePlane(width: 0.42, height: 0.42)
        var material = UnlitMaterial()
        if let cg = Self.loadSprite(named: pose.spriteAsset) ?? Self.loadBundlePNG(pose: pose),
           let tex = try? TextureResource.generate(from: cg, options: .init(semantic: .color)) {
            material.color = .init(tint: .white, texture: .init(tex))
        } else {
            material.color = .init(tint: UIColor(red: 0.89, green: 0.60, blue: 0.29, alpha: 0.95))
        }

        billboard = ModelEntity(mesh: mesh, materials: [material])
        billboard.position = .init(0, 0.22, 0)
        billboard.name = "simba-\(pose.id)"
        billboard.generateCollisionShapes(recursive: true)
        billboard.components.set(InputTargetComponent())

        // Soft ground shadow disc
        let shadowMesh = MeshResource.generatePlane(width: 0.28, depth: 0.14)
        let shadowMat = UnlitMaterial(color: UIColor.black.withAlphaComponent(0.28))
        let shadow = ModelEntity(mesh: shadowMesh, materials: [shadowMat])
        shadow.position = .init(0, 0.005, 0.02)

        anchor.addChild(shadow)
        anchor.addChild(billboard)

        startLiving()
    }

    func handleTap() {
        onTapped?(pose)
    }

    func callToward(_ worldPoint: SIMD3<Float>) {
        mood = .play
        targetPosition = worldPoint + SIMD3<Float>(
            Float.random(in: -0.15...0.15),
            0,
            Float.random(in: -0.15...0.15)
        )
        applyPoseTexture()
    }

    func play() {
        mood = .play
        phase = 0
    }

    private func startLiving() {
        // Pose morph every few seconds
        poseTimer = Timer.publish(every: Double.random(in: 5...9), on: .main, in: .common)
            .autoconnect()
            .sink { [weak self] _ in
                self?.swapRandomPose()
            }

        // Continuous motion tick ~30fps
        motionTimer = Timer.publish(every: 1.0 / 30.0, on: .main, in: .common)
            .autoconnect()
            .sink { [weak self] _ in
                self?.tick()
            }
    }

    private func tick() {
        phase += mood == .play ? 0.28 : 0.12

        // Wander
        let toTarget = targetPosition - anchor.position
        let dist = length(toTarget)
        let speed: Float = mood == .play ? 0.55 : mood == .sleep ? 0.08 : 0.22
        if dist > 0.04 {
            let step = normalize(toTarget) * min(speed * (1.0 / 30.0), dist)
            anchor.position += step
        } else if mood != .sleep {
            // New wander around original spawn
            let angle = Float.random(in: 0...(2 * .pi))
            let radius = Float.random(in: 0.25...1.1)
            targetPosition = basePosition + SIMD3<Float>(cos(angle) * radius, 0, sin(angle) * radius)
        }

        // Billboard always faces camera approx via look-at handled by parent ARView; bob locally
        let bob: Float
        let scale: Float
        switch mood {
        case .play:
            bob = abs(sin(phase)) * 0.06
            scale = 1.0 + abs(sin(phase * 1.4)) * 0.08
        case .sleep:
            bob = sin(phase * 0.5) * 0.008
            scale = 0.96 + sin(phase * 0.5) * 0.02
        case .curious:
            bob = sin(phase) * 0.02
            scale = 1.02
            billboard.orientation = simd_quatf(angle: sin(phase) * 0.18, axis: [0, 0, 1])
        case .stretch:
            bob = 0.01
            scale = 1.0
            billboard.scale = .init(1.08 + sin(phase) * 0.04, 0.92 - sin(phase) * 0.03, 1)
            return
        case .idle:
            bob = sin(phase) * 0.018
            scale = 1.0 + sin(phase) * 0.02
        }

        billboard.position.y = 0.22 + bob
        if mood != .curious {
            billboard.orientation = simd_quatf(angle: sin(phase * 0.4) * 0.06, axis: [0, 1, 0])
        }
        billboard.scale = .init(repeating: scale)
    }

    private func swapRandomPose() {
        guard let next = PoseCatalog.all.randomElement() else { return }
        pose = next
        mood = SimbaMood(raw: next.mood)
        applyPoseTexture()
        // Pop animation
        billboard.scale = .init(repeating: 0.7)
        var t = billboard.transform
        t.scale = .init(repeating: 1)
        billboard.move(to: t, relativeTo: billboard.parent, duration: 0.35, timingFunction: .easeOut)
    }

    private func applyPoseTexture() {
        guard var material = billboard.model?.materials.first as? UnlitMaterial else { return }
        if let cg = Self.loadSprite(named: pose.spriteAsset) ?? Self.loadBundlePNG(pose: pose) {
            if let tex = try? TextureResource.generate(from: cg, options: .init(semantic: .color)) {
                material.color = .init(tint: .white, texture: .init(tex))
                billboard.model?.materials = [material]
            }
        }
    }

    private static func loadSprite(named name: String) -> CGImage? {
        if let img = UIImage(named: name)?.cgImage { return img }
        return nil
    }

    private static func loadBundlePNG(pose: SimbaPose) -> CGImage? {
        // Resources/Poses/00_hello.png
        if let url = Bundle.main.url(forResource: pose.assetName, withExtension: "png", subdirectory: "Poses")
            ?? Bundle.main.url(forResource: pose.assetName, withExtension: "png") {
            return UIImage(contentsOfFile: url.path)?.cgImage
        }
        return nil
    }

    func remove() {
        poseTimer?.cancel()
        motionTimer?.cancel()
        anchor.removeFromParent()
    }
}
