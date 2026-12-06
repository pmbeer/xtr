import SwiftUI
import UIKit

struct StartView: View {
    var onStart: () -> Void

    private var heroName: String {
        PoseCatalog.pose(id: "friend")?.photoAsset
            ?? PoseCatalog.all.last?.photoAsset
            ?? ""
    }

    private var heroBundlePhoto: String {
        PoseCatalog.pose(id: "friend")?.assetName
            ?? PoseCatalog.all.last?.assetName
            ?? ""
    }

    var body: some View {
        ZStack(alignment: .bottom) {
            GeometryReader { geo in
                ZStack {
                    heroImage
                        .scaledToFill()
                        .frame(width: geo.size.width, height: geo.size.height * 0.72)
                        .clipped()
                        .scaleEffect(1.08)
                        .modifier(HeroDrift())

                    LinearGradient(
                        colors: [
                            .clear,
                            SimbaTheme.night.opacity(0.2),
                            SimbaTheme.night
                        ],
                        startPoint: .top,
                        endPoint: .bottom
                    )
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            }
            .ignoresSafeArea()

            RadialGradient(
                colors: [SimbaTheme.ginger.opacity(0.45), .clear],
                center: .top,
                startRadius: 20,
                endRadius: 280
            )
            .ignoresSafeArea()
            .allowsHitTesting(false)
            .modifier(GlowPulse())

            VStack(alignment: .leading, spacing: 10) {
                Text("Симба")
                    .font(.custom("Georgia", size: 52).weight(.bold))
                    .foregroundStyle(SimbaTheme.brandGradient)

                Text("Найди рыжего\nв своём мире")
                    .font(.custom("Georgia", size: 26).weight(.medium))
                    .foregroundStyle(SimbaTheme.cream)
                    .lineSpacing(2)

                Text("Наведи камеру — Симба появится рядом, будет играть и бегать, как живой. Погладь его, чтобы сохранить воспоминание.")
                    .font(.system(size: 15, weight: .medium, design: .rounded))
                    .foregroundStyle(SimbaTheme.cream.opacity(0.78))
                    .padding(.bottom, 8)

                Button(action: onStart) {
                    HStack(spacing: 10) {
                        Image(systemName: "pawprint.fill")
                        Text("Начать охоту")
                            .fontWeight(.semibold)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 16)
                    .foregroundStyle(SimbaTheme.ink)
                    .background(SimbaTheme.brandGradient)
                    .clipShape(Capsule())
                    .shadow(color: SimbaTheme.gingerDeep.opacity(0.45), radius: 16, y: 8)
                }

                Text("Нужна камера и ARKit")
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(SimbaTheme.cream.opacity(0.45))
                    .frame(maxWidth: .infinity)
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 28)
        }
    }

    @ViewBuilder
    private var heroImage: some View {
        if UIImage(named: heroName) != nil {
            Image(heroName).resizable()
        } else if let path = Bundle.main.path(forResource: heroBundlePhoto, ofType: "jpg", inDirectory: "Poses")
                    ?? Bundle.main.path(forResource: heroBundlePhoto, ofType: "jpg"),
                  let ui = UIImage(contentsOfFile: path) {
            Image(uiImage: ui).resizable()
        } else {
            SimbaTheme.gingerDeep
        }
    }
}

private struct HeroDrift: ViewModifier {
    @State private var on = false
    func body(content: Content) -> some View {
        content
            .scaleEffect(on ? 1.12 : 1.06)
            .offset(y: on ? -6 : 0)
            .onAppear {
                withAnimation(.easeInOut(duration: 10).repeatForever(autoreverses: true)) {
                    on = true
                }
            }
    }
}

private struct GlowPulse: ViewModifier {
    @State private var on = false
    func body(content: Content) -> some View {
        content
            .opacity(on ? 1 : 0.65)
            .scaleEffect(on ? 1.05 : 1)
            .onAppear {
                withAnimation(.easeInOut(duration: 4).repeatForever(autoreverses: true)) {
                    on = true
                }
            }
    }
}
