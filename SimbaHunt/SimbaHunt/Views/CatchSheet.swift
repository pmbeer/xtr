import SwiftUI
import UIKit

struct CatchSheet: View {
    let pose: SimbaPose
    var onKeep: () -> Void
    var onDismiss: () -> Void

    var body: some View {
        ZStack(alignment: .bottom) {
            Color.black.opacity(0.55)
                .ignoresSafeArea()
                .onTapGesture(perform: onDismiss)

            VStack(spacing: 12) {
                poseImage
                    .resizable()
                    .scaledToFill()
                    .frame(maxWidth: .infinity)
                    .frame(height: 280)
                    .clipped()
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))

                Text(pose.title)
                    .font(.custom("Georgia", size: 24).weight(.semibold))
                    .foregroundStyle(SimbaTheme.ink)
                    .frame(maxWidth: .infinity, alignment: .leading)

                Text(pose.caption)
                    .font(.system(size: 15, weight: .medium, design: .rounded))
                    .foregroundStyle(SimbaTheme.ink.opacity(0.7))
                    .frame(maxWidth: .infinity, alignment: .leading)

                Button(action: onKeep) {
                    Text("Сохранить в альбом")
                        .fontWeight(.semibold)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 15)
                        .foregroundStyle(SimbaTheme.ink)
                        .background(SimbaTheme.brandGradient, in: Capsule())
                }

                Button("Продолжить охоту", action: onDismiss)
                    .font(.system(size: 15, weight: .medium, design: .rounded))
                    .foregroundStyle(SimbaTheme.ink.opacity(0.55))
                    .padding(.top, 2)
            }
            .padding(18)
            .background(SimbaTheme.cream, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
            .padding(.horizontal, 16)
            .padding(.bottom, 16)
            .transition(.move(edge: .bottom).combined(with: .opacity))
        }
    }

    private var poseImage: Image {
        if let ui = UIImage(named: pose.photoAsset) {
            return Image(uiImage: ui)
        }
        if let path = Bundle.main.path(forResource: pose.assetName, ofType: "jpg", inDirectory: "Poses")
            ?? Bundle.main.path(forResource: pose.assetName, ofType: "jpg"),
           let ui = UIImage(contentsOfFile: path) {
            return Image(uiImage: ui)
        }
        return Image(systemName: "pawprint.fill")
    }
}
