import SwiftUI
import RealityKit
import ARKit
import Combine

struct ARHuntContainer: UIViewRepresentable {
    @Binding var statusText: String
    @Binding var toast: String?
    @Binding var radarAngles: [Double]
    var callToken: Int
    var playToken: Int
    @Binding var removeID: String?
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
        arView.session.run(config, options: [.resetTracking, .removeExistingAnchors])

        let coaching = ARCoachingOverlayView(frame: arView.bounds)
        coaching.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        coaching.session = arView.session
        coaching.goal = .horizontalPlane
        coaching.activatesAutomatically = true
        arView.addSubview(coaching)

        let tap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handleTap(_:)))
        arView.addGestureRecognizer(tap)

        context.coordinator.arView = arView
        context.coordinator.coaching = coaching
        context.coordinator.statusBinding = { statusText = $0 }
        context.coordinator.toastBinding = { toast = $0 }
        context.coordinator.radarBinding = { radarAngles = $0 }
        context.coordinator.start()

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
        if let id = removeID {
            context.coordinator.removeCaught(id: id)
            DispatchQueue.main.async { removeID = nil }
        }
    }

    static func dismantleUIView(_ uiView: ARView, coordinator: Coordinator) {
        coordinator.teardown()
        uiView.session.pause()
    }

    @MainActor
    final class Coordinator: NSObject {
        var arView: ARView?
        var coaching: ARCoachingOverlayView?
        var simbas: [LivingSimba] = []
        var onCatch: (SimbaPose) -> Void
        var statusBinding: ((String) -> Void)?
        var toastBinding: ((String?) -> Void)?
        var radarBinding: (([Double]) -> Void)?
        var lastCallToken = 0
        var lastPlayToken = 0
        private var statusTimer: AnyCancellable?
        private var spawnWork: DispatchWorkItem?
        private var didSpawn = false
        private var floorY: Float = 0

        init(onCatch: @escaping (SimbaPose) -> Void) {
            self.onCatch = onCatch
        }

        func start() {
            statusBinding?("Наведи камеру на пол…")
            let work = DispatchWorkItem { [weak self] in
                self?.spawnInitial()
            }
            spawnWork = work
            // Give ARKit a moment to track, then place Simba around the user.
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.8, execute: work)

            statusTimer = Timer.publish(every: 0.35, on: .main, in: .common)
                .autoconnect()
                .sink { [weak self] _ in self?.refreshStatus() }
        }

        func spawnInitial() {
            guard let arView, !didSpawn else { return }
            didSpawn = true
            coaching?.setActive(false, animated: true)

            if let cam = arView.session.currentFrame?.camera {
                floorY = cam.transform.columns.3.y - 1.2
                // Prefer a stable floor estimate from any plane anchor if present.
                if let plane = arView.session.currentFrame?.anchors.compactMap({ $0 as? ARPlaneAnchor }).first {
                    floorY = plane.transform.columns.3.y
                }
            }

            let camPos = cameraGroundPosition()
            let poses = Array(PoseCatalog.all.shuffled().prefix(5))
            for (i, pose) in poses.enumerated() {
                let angle = Float(i) / Float(max(poses.count, 1)) * (.pi * 2) + 0.35
                let dist = Float.random(in: 0.9...1.75)
                let pos = SIMD3<Float>(
                    camPos.x + cos(angle) * dist,
                    floorY,
                    camPos.z + sin(angle) * dist
                )
                let living = LivingSimba(pose: pose, position: pos)
                living.onTapped = { [weak self] p in self?.onCatch(p) }
                arView.scene.addAnchor(living.anchor)
                simbas.append(living)
            }
            statusBinding?("Симба рядом — оглянись")
            toastBinding?("Найдено \(simbas.count) Симбы")
        }

        private func cameraGroundPosition() -> SIMD3<Float> {
            guard let cam = arView?.session.currentFrame?.camera else {
                return SIMD3(0, floorY, 0)
            }
            return SIMD3(cam.transform.columns.3.x, floorY, cam.transform.columns.3.z)
        }

        func callNearest() {
            guard let arView, let cam = arView.session.currentFrame?.camera else {
                toastBinding?("Подожди — камера ещё настраивается")
                return
            }
            if !didSpawn { spawnInitial() }
            var forward = -SIMD3<Float>(cam.transform.columns.2.x, 0, cam.transform.columns.2.z)
            if length(forward) < 0.001 { forward = SIMD3(0, 0, -1) }
            forward = normalize(forward)
            let ahead = SIMD3<Float>(
                cam.transform.columns.3.x,
                floorY,
                cam.transform.columns.3.z
            ) + forward * 0.75
            simbas.min(by: {
                length($0.worldPosition - ahead) < length($1.worldPosition - ahead)
            })?.callToward(ahead)
            toastBinding?("Симба бежит к тебе!")
        }

        func playAll() {
            if !didSpawn { spawnInitial() }
            simbas.forEach { $0.play() }
            toastBinding?("Время игр!")
        }

        private func refreshStatus() {
            guard let arView, let cam = arView.session.currentFrame?.camera else { return }
            let camPos = SIMD3<Float>(
                cam.transform.columns.3.x,
                cam.transform.columns.3.y,
                cam.transform.columns.3.z
            )

            var forward = -SIMD3<Float>(cam.transform.columns.2.x, 0, cam.transform.columns.2.z)
            if length(forward) < 0.001 { forward = SIMD3(0, 0, -1) }
            forward = normalize(forward)
            let heading = atan2(forward.x, forward.z)

            var angles: [Double] = []
            for living in simbas {
                living.faceCamera(at: camPos)
                let delta = living.worldPosition - camPos
                angles.append(Double(atan2(delta.x, delta.z) - heading))
            }
            radarBinding?(angles)

            guard let nearest = simbas.min(by: {
                length($0.worldPosition - camPos) < length($1.worldPosition - camPos)
            }) else {
                statusBinding?(didSpawn ? "Позови Симбу" : "Наведи на пол…")
                return
            }
            let d = length(nearest.worldPosition - camPos)
            if d < 0.9 {
                statusBinding?("Нажми на Симбу — сохранить момент")
            } else if d < 1.6 {
                statusBinding?("\(nearest.currentPose.title) · почти рядом")
            } else {
                statusBinding?("\(nearest.currentPose.title) · смотри на радар")
            }
        }

        @objc func handleTap(_ gesture: UITapGestureRecognizer) {
            guard let arView else { return }
            let loc = gesture.location(in: arView)
            guard let entity = arView.entity(at: loc) else { return }
            var current: Entity? = entity
            while let node = current {
                if node.name.hasPrefix("simba-") {
                    let id = String(node.name.dropFirst("simba-".count))
                    if let living = simbas.first(where: { $0.currentPose.id == id }) {
                        living.handleTap()
                        return
                    }
                }
                current = node.parent
            }
        }

        func removeCaught(id: String) {
            if let idx = simbas.firstIndex(where: { $0.currentPose.id == id }) {
                simbas[idx].remove()
                simbas.remove(at: idx)
            }
            guard simbas.count < 3, let arView else { return }
            let used = Set(simbas.map(\.currentPose.id))
            guard let next = PoseCatalog.all.shuffled().first(where: { !used.contains($0.id) }) else { return }
            let origin = cameraGroundPosition()
            let angle = Float.random(in: 0...(2 * .pi))
            let pos = origin + SIMD3(cos(angle) * 1.25, 0, sin(angle) * 1.25)
            let living = LivingSimba(pose: next, position: pos)
            living.onTapped = { [weak self] p in self?.onCatch(p) }
            arView.scene.addAnchor(living.anchor)
            simbas.append(living)
        }

        func teardown() {
            spawnWork?.cancel()
            statusTimer?.cancel()
            simbas.forEach { $0.remove() }
            simbas.removeAll()
            coaching?.removeFromSuperview()
        }
    }
}
