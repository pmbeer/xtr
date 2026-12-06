import SwiftUI

enum SimbaTheme {
    static let ginger = Color(red: 0.89, green: 0.60, blue: 0.29)
    static let gingerDeep = Color(red: 0.77, green: 0.45, blue: 0.18)
    static let blush = Color(red: 0.94, green: 0.72, blue: 0.69)
    static let cream = Color(red: 1.0, green: 0.97, blue: 0.94)
    static let ink = Color(red: 0.16, green: 0.11, blue: 0.08)
    static let night = Color(red: 0.10, green: 0.07, blue: 0.05)

    static var brandGradient: LinearGradient {
        LinearGradient(
            colors: [Color(red: 1, green: 0.82, blue: 0.60), ginger, gingerDeep],
            startPoint: .topLeading,
            endPoint: .bottomTrailing
        )
    }
}
