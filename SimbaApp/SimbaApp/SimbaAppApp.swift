import SwiftUI

@main
struct SimbaAppApp: App {
    init() {
        LocationBootstrap.shared.prepare()
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .preferredColorScheme(.dark)
                .ignoresSafeArea()
        }
    }
}
