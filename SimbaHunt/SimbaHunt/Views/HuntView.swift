import SwiftUI

struct HuntView: View {
    @EnvironmentObject private var album: AlbumStore

    var onClose: () -> Void
    var onAlbum: () -> Void

    @State private var status = "Наведи камеру на пол…"
    @State private var toast: String?
    @State private var radarAngles: [Double] = []
    @State private var callToken = 0
    @State private var playToken = 0
    @State private var pending: SimbaPose?
    @State private var showCatch = false
    @State private var removeID: String?

    var body: some View {
        ZStack {
            ARHuntContainer(
                statusText: $status,
                toast: $toast,
                radarAngles: $radarAngles,
                callToken: callToken,
                playToken: playToken,
                removeID: $removeID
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

                    Spacer(minLength: 8)

                    Text(status)
                        .font(.system(size: 13, weight: .semibold, design: .rounded))
                        .foregroundStyle(SimbaTheme.cream)
                        .shadow(color: .black.opacity(0.5), radius: 4)
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: 210)

                    Spacer(minLength: 8)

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

                if let toast {
                    Text(toast)
                        .font(.system(size: 14, weight: .semibold, design: .rounded))
                        .padding(.horizontal, 16)
                        .padding(.vertical, 10)
                        .background(.black.opacity(0.55), in: Capsule())
                        .foregroundStyle(SimbaTheme.cream)
                        .padding(.top, 10)
                        .transition(.move(edge: .top).combined(with: .opacity))
                        .onAppear {
                            DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) {
                                withAnimation { self.toast = nil }
                            }
                        }
                }

                Spacer()

                HStack(alignment: .bottom) {
                    Spacer()
                    RadarView(angles: radarAngles)
                        .padding(.trailing, 16)
                        .padding(.bottom, 8)
                }

                HStack(spacing: 12) {
                    Button("Позвать") { callToken += 1 }
                        .font(.system(size: 15, weight: .semibold, design: .rounded))
                        .foregroundStyle(SimbaTheme.cream)
                        .padding(.horizontal, 22)
                        .padding(.vertical, 14)
                        .background(.ultraThinMaterial, in: Capsule())

                    Button("Играть") { playToken += 1 }
                        .font(.system(size: 15, weight: .semibold, design: .rounded))
                        .foregroundStyle(SimbaTheme.ink)
                        .padding(.horizontal, 28)
                        .padding(.vertical, 14)
                        .background(SimbaTheme.brandGradient, in: Capsule())
                        .shadow(color: SimbaTheme.gingerDeep.opacity(0.35), radius: 10, y: 4)
                }
                .padding(.bottom, 24)
            }

            if showCatch, let pending {
                CatchSheet(
                    pose: pending,
                    onKeep: {
                        album.catchPose(pending.id)
                        removeID = pending.id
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
