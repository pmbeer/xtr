import Foundation
import Network

/// Tiny localhost static server so WKWebView gets a secure context (camera works).
final class LocalWWWServer {
    static let shared = LocalWWWServer()

    private var listener: NWListener?
    private(set) var port: UInt16 = 0
    private let queue = DispatchQueue(label: "simba.www.server")

    var baseURL: URL {
        URL(string: "http://127.0.0.1:\(port)/")!
    }

    private var root: URL {
        if let url = Bundle.main.resourceURL?.appendingPathComponent("www", isDirectory: true),
           FileManager.default.fileExists(atPath: url.path) {
            return url
        }
        return Bundle.main.bundleURL
    }

    @discardableResult
    func start() throws -> URL {
        if listener != nil, port != 0 { return baseURL }

        let params = NWParameters.tcp
        let listener = try NWListener(using: params, on: .any)
        self.listener = listener

        let ready = DispatchSemaphore(value: 0)
        var startError: Error?

        listener.stateUpdateHandler = { [weak self] state in
            guard let self else { return }
            switch state {
            case .ready:
                if let p = listener.port?.rawValue {
                    self.port = p
                }
                ready.signal()
            case .failed(let error):
                startError = error
                ready.signal()
            default:
                break
            }
        }

        listener.newConnectionHandler = { [weak self] connection in
            self?.handle(connection)
        }

        listener.start(queue: queue)
        _ = ready.wait(timeout: .now() + 3)
        if let startError { throw startError }
        guard port != 0 else {
            throw NSError(domain: "SimbaServer", code: 1, userInfo: [
                NSLocalizedDescriptionKey: "Не удалось запустить локальный сервер"
            ])
        }
        return baseURL
    }

    private func handle(_ connection: NWConnection) {
        connection.start(queue: queue)
        receive(on: connection, buffer: Data())
    }

    private func receive(on connection: NWConnection, buffer: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 64 * 1024) { [weak self] data, _, isComplete, error in
            guard let self else { return }
            if let error {
                connection.cancel()
                return
            }
            var buf = buffer
            if let data { buf.append(data) }

            if let range = buf.range(of: Data("\r\n\r\n".utf8)) {
                let headerData = buf.subdata(in: buf.startIndex..<range.lowerBound)
                let header = String(data: headerData, encoding: .utf8) ?? ""
                self.respond(to: header, on: connection)
                return
            }

            if isComplete {
                connection.cancel()
                return
            }
            self.receive(on: connection, buffer: buf)
        }
    }

    private func respond(to header: String, on connection: NWConnection) {
        let lines = header.split(whereSeparator: \.isNewline)
        guard let requestLine = lines.first else {
            connection.cancel()
            return
        }
        let parts = requestLine.split(separator: " ")
        guard parts.count >= 2, parts[0] == "GET" else {
            send(status: 405, contentType: "text/plain", body: Data("Method Not Allowed".utf8), on: connection)
            return
        }

        var path = String(parts[1])
        if let q = path.firstIndex(of: "?") {
            path = String(path[..<q])
        }
        path = path.removingPercentEncoding ?? path
        if path == "/" || path.isEmpty { path = "/index.html" }

        // Prevent path traversal
        let relative = path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        let fileURL = root.appendingPathComponent(relative)
        let standardized = fileURL.standardizedFileURL
        guard standardized.path.hasPrefix(root.standardizedFileURL.path) else {
            send(status: 403, contentType: "text/plain", body: Data("Forbidden".utf8), on: connection)
            return
        }

        guard let body = try? Data(contentsOf: standardized) else {
            send(status: 404, contentType: "text/plain", body: Data("Not Found".utf8), on: connection)
            return
        }

        send(status: 200, contentType: mimeType(for: standardized.pathExtension), body: body, on: connection)
    }

    private func send(status: Int, contentType: String, body: Data, on connection: NWConnection) {
        let reason = status == 200 ? "OK" : status == 404 ? "Not Found" : "Error"
        var header = "HTTP/1.1 \(status) \(reason)\r\n"
        header += "Content-Type: \(contentType)\r\n"
        header += "Content-Length: \(body.count)\r\n"
        header += "Connection: close\r\n"
        header += "Cache-Control: no-cache\r\n"
        header += "Access-Control-Allow-Origin: *\r\n"
        header += "\r\n"
        var packet = Data(header.utf8)
        packet.append(body)
        connection.send(content: packet, completion: .contentProcessed { _ in
            connection.cancel()
        })
    }

    private func mimeType(for ext: String) -> String {
        switch ext.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json": return "application/json"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "webp": return "image/webp"
        case "webmanifest": return "application/manifest+json"
        case "svg": return "image/svg+xml"
        default: return "application/octet-stream"
        }
    }
}
