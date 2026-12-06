import Foundation
import Combine

@MainActor
final class AlbumStore: ObservableObject {
    @Published private(set) var caughtIDs: Set<String> {
        didSet { persist() }
    }

    private let key = "simba.caught.v1"

    init() {
        if let data = UserDefaults.standard.array(forKey: key) as? [String] {
            caughtIDs = Set(data)
        } else {
            caughtIDs = []
        }
    }

    var caughtPoses: [SimbaPose] {
        PoseCatalog.all.filter { caughtIDs.contains($0.id) }
    }

    var progress: (Int, Int) {
        (caughtIDs.count, PoseCatalog.all.count)
    }

    func isCaught(_ id: String) -> Bool {
        caughtIDs.contains(id)
    }

    func catchPose(_ id: String) {
        caughtIDs.insert(id)
    }

    private func persist() {
        UserDefaults.standard.set(Array(caughtIDs), forKey: key)
    }
}
