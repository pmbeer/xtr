import Foundation

struct SimbaPose: Identifiable, Codable, Hashable {
    let id: String
    let index: Int
    let sprite: String
    let photo: String
    let title: String
    let caption: String
    let mood: String
    let assetName: String

    var spriteAsset: String { "\(assetName)_sprite" }
    var photoAsset: String { "\(assetName)_photo" }
}

enum PoseCatalog {
    static let all: [SimbaPose] = {
        guard
            let url = Bundle.main.url(forResource: "poses", withExtension: "json"),
            let data = try? Data(contentsOf: url),
            let poses = try? JSONDecoder().decode([SimbaPose].self, from: data)
        else {
            return []
        }
        return poses
    }()

    static func pose(id: String) -> SimbaPose? {
        all.first { $0.id == id }
    }
}
