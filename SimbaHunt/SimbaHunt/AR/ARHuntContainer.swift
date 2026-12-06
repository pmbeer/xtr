import SwiftUI
import RealityKit
import ARKit
import Combine

struct ARHuntContainer: UIViewRepresentable {
    @Binding var statusText: String
    @Binding var toast: String?
    var callToken: Int
    var playToken: Int
    var onCatch: (SimbaPose) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onCatch: onCatch)
    }

    func makeUIView(context: Context) -> ARView {
        let arView = ARView(frame: .zero)
        arView.automaticallyConfigureSession = false
        arView.renderOptions.insert(.disableMotionBlur)

        let config = ARWorldTrackingConfiguration()
        config.planeDetection = [.horizontal]
        config.environmentTexturing = .automatic
        if ARWorldTrackingConfiguration.supportsFrameSemantics(.personSegmentationWithDepth) {
            // Keep off by default for performance; Simba floats in world space
        }
        arView.session.run(config, options: [.resetTracking, .removeExistingAnchors])

        let tap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handleTap(_:)))
        arView.addGestureRecognizer(tap)

        context.coordinator.arView = arView
        context.coordinator.statusBinding = { statusText = $0 }
        context.coordinator.toastBinding = { toast = $0 }
        context.coordinator.spawnInitial()

        return arView
    }

    func updateUIView(_ uiView: ARView, context: Context) {
        context.coordinator.onCatch = onCatch
        if callToken != context.coordinator.lastCallToken {
            context.coordinator.lastCallToken = callToken
            context.coordinator.callNearest()
        }
        if playToken != context.coordinator.lastPlayToken {
            context.coordinator.lastPlayToken = playToken
            context.coordinator.playAll()
        }
    }

    static func dismantleUIView(_ uiView: ARView, coordinator: Coordinator) {
        coordinator.teardown()
        uiView.session.pause()
    }

    @MainActor
    final class Coordinator: NSObject {
        var arView: ARView?
        var simbas: [LivingSimba] = []
        var onCatch: (SimbaPose) -> Void
        var statusBinding: ((String) -> Void)?
        var toastBinding: ((String?) -> Void)?
        var lastCallToken = 0
        var lastPlayToken = 0
        private var statusTimer: AnyCancellable?

        init(onCatch: @escaping (SimbaPose) -> Void) {
            self.onCatch = onCatch
        }

        func spawnInitial() {
            guard let arView else { return }
            let poses = PoseCatalog.all.shuffled().prefix(5)
            for (i, pose) in poses.enumerated() {
                let angle = Float(i) / Float(max(poses.count, 1)) * (.pi * 2)
                let dist = Float.random(in: 0.9...1.8)
                let pos = SIMD3<Float>(cos(angle) * dist, 0, -sin(angle) * dist - 0.4)
                let living = LivingSimba(pose: pose, position: pos)
                living.onTapped = { [weak self] p in
                    self?.onCatch(p)
                }
                arView.scene.addAnchor(living.anchor)
                simbas.append(living)
            }
            statusBinding?("Ищем Симбу вокруг тебя…")
            statusTimer = Timer.publish(every: 0.8, on: .main, in: .common)
                .autoconnect()
                .sink { [weak self] _ in self?.refreshStatus() }
        }

        func callNearest() {
            guard let arView, let cam = arView.session.currentFrame?.camera else {
                toastBinding?("Подожди — камера ещё настраивается")
                return
            }
            let transform = cam.transform
            let forward = -SIMD3<Float>(transform.columns.2.x, 0, transform.columns.2.z)
            let ahead = SIMD3<Float>(transform.columns.3.x, 0, transform.columns.3.z) + normalize(forward) * 0.7
            simbas.min(by: {
                length($0.anchor.position - ahead) < length($1.anchor.position - ahead)
            })?.callToward(ahead)
            toastBinding?("Симба бежит к тебе!")
        }

        func playAll() {
            simbas.forEach { $0.play() }
            toastBinding?("Время игр!")
        }

        private func refreshStatus() {
            guard let arView, let cam = arView.session.currentFrame?.camera else { return }
            let camPos = SIMD3<Float>(cam.transform.columns.3.x, cam.transform.columns.3.y, cam.transform.columns.3.z)
            // Keep sprites facing the user (billboard-ish)
            for living in simbas {
                let pos = living.anchor.position(relativeTo: nil)
                living.anchor.look(at: camPos, from: pos, relativeTo: nil)
            }
            guard let nearest = simbas.min(by: {
                length($0.anchor.position - camPos) < length($1.anchor.position - camPos)
            }) else {
                statusBinding?("Позови Симбу")
                return
            }
            let d = length(nearest.anchor.position - camPos)
            if d < 0.85 {
                statusBinding?("Нажми на Симбу — сохранить момент")
            } else if d < 1.5 {
                statusBinding?("\(nearest.currentPose.title) · почти рядом")
            } else {
                statusBinding?("\(nearest.currentPose.title) · ищи вокруг")
            }
        }

        @objc func handleTap(_ gesture: UITapGestureRecognizer) {
            guard let arView else { return }
            let loc = gesture.location(in: arView)
            if let entity = arView.entity(at: loc) {
                // Climb to find LivingSimba via name prefix
                var current: Entity? = entity
                while let c = current {
                    if c.name.hasPrefix("simba-") {
                        let id = String(c.name.dropFirst("simba-".count))
                        if let living = simbas.first(where: { $0.currentPose.id == id }) {
                            living.handleTap()
                            return
                        }
                    }
                    current = c.parent
                }
            }
        }

        func teardown() {
            statusTimer?.cancel()
            simbas.forEach { $0.remove() }
            simbas.removeAll()
        }
    }
}
