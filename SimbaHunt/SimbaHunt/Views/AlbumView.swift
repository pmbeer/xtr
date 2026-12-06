import SwiftUI
import UIKit

struct AlbumView: View {
    @EnvironmentObject private var album: AlbumStore
    var onBack: () -> Void

    private let columns = [
        GridItem(.flexible(), spacing: 10),
        GridItem(.flexible(), spacing: 10)
    ]

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button(action: onBack) {
                    Image(systemName: "chevron.left")
                        .font(.system(size: 14, weight: .bold))
                        .frame(width: 40, height: 40)
                        .background(.ultraThinMaterial, in: Circle())
                }
                .foregroundStyle(SimbaTheme.cream)

                Text("Воспоминания")
                    .font(.custom("Georgia", size: 24).weight(.medium))
                    .foregroundStyle(SimbaTheme.cream)

                Spacer()

                Text("\(album.progress.0)")
                    .font(.system(size: 14, weight: .semibold, design: .rounded))
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(.ultraThinMaterial, in: Capsule())
                    .foregroundStyle(SimbaTheme.cream)
            }
            .padding(.horizontal, 16)
            .padding(.top, 12)
            .padding(.bottom, 8)

            if album.caughtPoses.isEmpty {
                Spacer()
                Text("Пока пусто.\nНайди Симбу в камере и погладь его.")
                    .multilineTextAlignment(.center)
                    .font(.system(size: 15, weight: .medium, design: .rounded))
                    .foregroundStyle(SimbaTheme.cream.opacity(0.55))
                    .padding()
                Spacer()
            } else {
                ScrollView {
                    LazyVGrid(columns: columns, spacing: 10) {
                        ForEach(Array(album.caughtPoses.enumerated()), id: \.element.id) { index, pose in
                            albumCell(pose)
                                .opacity(1)
                                .animation(.easeOut.delay(Double(index) * 0.04), value: album.caughtPoses.count)
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 28)
                }
            }
        }
        .background(
            RadialGradient(
                colors: [Color(red: 0.23, green: 0.14, blue: 0.09), SimbaTheme.night],
                center: .top,
                startRadius: 10,
                endRadius: 500
            )
            .ignoresSafeArea()
        )
    }

    private func albumCell(_ pose: SimbaPose) -> some View {
        ZStack(alignment: .bottomLeading) {
            photo(pose)
                .resizable()
                .scaledToFill()
                .frame(minHeight: 180)
                .clipped()

            LinearGradient(colors: [.clear, .black.opacity(0.75)], startPoint: .center, endPoint: .bottom)

            Text(pose.title)
                .font(.system(size: 13, weight: .semibold, design: .rounded))
                .foregroundStyle(SimbaTheme.cream)
                .padding(10)
        }
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private func photo(_ pose: SimbaPose) -> Image {
        if let ui = UIImage(named: pose.photoAsset) {
            return Image(uiImage: ui)
        }
        if let path = Bundle.main.path(forResource: pose.assetName, ofType: "jpg", inDirectory: "Poses")
            ?? Bundle.main.path(forResource: pose.assetName, ofType: "jpg"),
           let ui = UIImage(contentsOfFile: path) {
            return Image(uiImage: ui)
        }
        return Image(systemName: "photo")
    }
}
