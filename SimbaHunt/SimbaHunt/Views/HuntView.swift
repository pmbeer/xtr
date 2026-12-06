import SwiftUI

struct HuntView: View {
    @EnvironmentObject private var album: AlbumStore

    var onClose: () -> Void
    var onAlbum: () -> Void

    @State private var status = "Ищем Симбу…"
    @State private var toast: String?
    @State private var callToken = 0
    @State private var playToken = 0
    @State private var pending: SimbaPose?
    @State private var showCatch = false

    var body: some View {
        ZStack {
            ARHuntContainer(
                statusText: $status,
                toast: $toast,
                callToken: callToken,
                playToken: playToken
            ) { pose in
                pending = pose
                withAnimation(.spring(response: 0.4, dampingFraction: 0.86)) {
                    showCatch = true
                }
            }
            .ignoresSafeArea()

            VStack {
                HStack {
                    Button(action: onAlbum) {
                        Text("\(album.progress.0)/\(album.progress.1)")
                            .font(.system(size: 14, weight: .semibold, design: .rounded))
                            .padding(.horizontal, 14)
                            .padding(.vertical, 10)
                            .background(.ultraThinMaterial, in: Capsule())
                    }
                    .foregroundStyle(SimbaTheme.cream)

                    Spacer()

                    Text(status)
                        .font(.system(size: 13, weight: .semibold, design: .rounded))
                        .foregroundStyle(SimbaTheme.cream)
                        .shadow(radius: 4)
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: 200)

                    Spacer()

                    Button(action: onClose) {
                        Image(systemName: "xmark")
                            .font(.system(size: 14, weight: .bold))
                            .frame(width: 40, height: 40)
                            .background(.ultraThinMaterial, in: Circle())
                    }
                    .foregroundStyle(SimbaTheme.cream)
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)

                Spacer()

                if let toast {
                    Text(toast)
                        .font(.system(size: 14, weight: .semibold, design: .rounded))
                        .padding(.horizontal, 16)
                        .padding(.vertical, 10)
                        .background(.black.opacity(0.55), in: Capsule())
                        .foregroundStyle(SimbaTheme.cream)
                        .transition(.move(edge: .top).combined(with: .opacity))
                        .onAppear {
                            DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) {
                                withAnimation { self.toast = nil }
                            }
                        }
                }

                Spacer()

                HStack(spacing: 12) {
                    Button("Позвать") {
                        callToken += 1
                    }
                    .font(.system(size: 15, weight: .semibold, design: .rounded))
                    .foregroundStyle(SimbaTheme.cream)
                    .padding(.horizontal, 22)
                    .padding(.vertical, 14)
                    .background(.ultraThinMaterial, in: Capsule())

                    Button("Играть") {
                        playToken += 1
                    }
                    .font(.system(size: 15, weight: .semibold, design: .rounded))
                    .foregroundStyle(SimbaTheme.ink)
                    .padding(.horizontal, 28)
                    .padding(.vertical, 14)
                    .background(SimbaTheme.brandGradient, in: Capsule())
                }
                .padding(.bottom, 24)
            }

            if showCatch, let pending {
                CatchSheet(
                    pose: pending,
                    onKeep: {
                        album.catchPose(pending.id)
                        toast = "Воспоминание «\(pending.title)» сохранено"
                        withAnimation { showCatch = false }
                    },
                    onDismiss: {
                        withAnimation { showCatch = false }
                    }
                )
                .transition(.opacity)
                .zIndex(10)
            }
        }
    }
}
