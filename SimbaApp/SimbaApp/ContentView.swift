import SwiftUI
import WebKit

struct ContentView: View {
    var body: some View {
        SimbaWebView()
            .ignoresSafeArea()
            .statusBarHidden(true)
    }
}

struct SimbaWebView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> WKWebView {
        let userScript = WKUserScript(
            source: "window.__SIMBA_NATIVE__ = true;",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )

        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.userContentController.addUserScript(userScript)

        let webpagePrefs = WKWebpagePreferences()
        webpagePrefs.allowsContentJavaScript = true
        config.defaultWebpagePreferences = webpagePrefs

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 0.10, green: 0.07, blue: 0.05, alpha: 1)
        webView.scrollView.backgroundColor = webView.backgroundColor
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator

        context.coordinator.webView = webView
        context.coordinator.startAndLoad()

        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        weak var webView: WKWebView?

        func startAndLoad() {
            DispatchQueue.global(qos: .userInitiated).async {
                do {
                    let base = try LocalWWWServer.shared.start()
                    // Skip Safari install gate inside the installed IPA.
                    var components = URLComponents(
                        url: base.appendingPathComponent("index.html"),
                        resolvingAgainstBaseURL: false
                    )!
                    components.queryItems = [URLQueryItem(name: "app", value: "1")]
                    let url = components.url!
                    DispatchQueue.main.async {
                        self.webView?.load(URLRequest(url: url))
                    }
                } catch {
                    DispatchQueue.main.async {
                        let html = """
                        <html><body style='background:#1a120c;color:#fff7ef;font-family:-apple-system;padding:40px'>
                        <h1>Симба</h1><p>Не удалось запустить приложение: \(error.localizedDescription)</p>
                        </body></html>
                        """
                        self.webView?.loadHTMLString(html, baseURL: nil)
                    }
                }
            }
        }

        func webView(
            _ webView: WKWebView,
            requestMediaCapturePermissionFor origin: WKSecurityOrigin,
            initiatedByFrame frame: WKFrameInfo,
            type: WKMediaCaptureType,
            decisionHandler: @escaping (WKPermissionDecision) -> Void
        ) {
            decisionHandler(.grant)
        }

        @available(iOS 15.0, *)
        func webView(
            _ webView: WKWebView,
            requestDeviceOrientationAndMotionPermissionFor origin: WKSecurityOrigin,
            initiatedByFrame frame: WKFrameInfo,
            decisionHandler: @escaping (WKPermissionDecision) -> Void
        ) {
            decisionHandler(.grant)
        }
    }
}
