import SwiftUI

struct RadarView: View {
    var angles: [Double]

    var body: some View {
        ZStack {
            Circle()
                .fill(Color.black.opacity(0.45))
            Circle()
                .stroke(SimbaTheme.ginger.opacity(0.35), lineWidth: 1)
                .padding(10)
                .modifier(RadarPulse())
            Circle()
                .stroke(SimbaTheme.ginger.opacity(0.25), lineWidth: 1)
                .padding(22)
                .modifier(RadarPulse(delay: 0.7))

            Circle()
                .fill(SimbaTheme.cream)
                .frame(width: 8, height: 8)
                .overlay(
                    Circle()
                        .stroke(SimbaTheme.ginger.opacity(0.6), lineWidth: 3)
                        .frame(width: 14, height: 14)
                )

            ForEach(Array(angles.enumerated()), id: \.offset) { _, angle in
                Circle()
                    .fill(SimbaTheme.ginger)
                    .frame(width: 9, height: 9)
                    .shadow(color: SimbaTheme.ginger.opacity(0.8), radius: 4)
                    .offset(y: -34)
                    .rotationEffect(.radians(angle))
            }
        }
        .frame(width: 96, height: 96)
        .overlay(
            Circle().stroke(SimbaTheme.cream.opacity(0.2), lineWidth: 1)
        )
    }
}

private struct RadarPulse: ViewModifier {
    var delay: Double = 0
    @State private var on = false

    func body(content: Content) -> some View {
        content
            .scaleEffect(on ? 1.15 : 0.85)
            .opacity(on ? 0 : 0.8)
            .onAppear {
                withAnimation(.easeOut(duration: 2.4).repeatForever(autoreverses: false).delay(delay)) {
                    on = true
                }
            }
    }
}
