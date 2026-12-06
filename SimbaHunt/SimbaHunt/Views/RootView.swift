import SwiftUI

enum AppScreen {
    case start
    case hunt
    case album
}

struct RootView: View {
    @EnvironmentObject private var album: AlbumStore
    @State private var screen: AppScreen = .start

    var body: some View {
        ZStack {
            SimbaTheme.night.ignoresSafeArea()

            switch screen {
            case .start:
                StartView {
                    withAnimation(.easeInOut(duration: 0.35)) {
                        screen = .hunt
                    }
                }
                .transition(.opacity)

            case .hunt:
                HuntView(
                    onClose: {
                        withAnimation { screen = .start }
                    },
                    onAlbum: {
                        withAnimation { screen = .album }
                    }
                )
                .transition(.opacity)

            case .album:
                AlbumView {
                    withAnimation { screen = .hunt }
                }
                .transition(.move(edge: .trailing).combined(with: .opacity))
            }
        }
        .animation(.easeInOut(duration: 0.3), value: screen)
    }
}
