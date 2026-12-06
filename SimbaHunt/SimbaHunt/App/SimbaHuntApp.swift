import SwiftUI

@main
struct SimbaHuntApp: App {
    @StateObject private var album = AlbumStore()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(album)
                .preferredColorScheme(.dark)
        }
    }
}
