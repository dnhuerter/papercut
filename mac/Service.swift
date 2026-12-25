// The local service (server/scripttopod.py): uses the one that is running, or starts one that ends with the app.
import Foundation

final class Service {
    static let address = URL(string: "http://127.0.0.1:8790/")!
    static let log = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs/ScriptToPod.log")

    private var process: Process?
    private let input = Pipe()  // the service stops when this end closes, also if the app crashes

    /// The ScriptToPod folder: where build.sh was run, or the one the app lies in if that was moved.
    static var folder: URL? {
        let built = Bundle.main.object(forInfoDictionaryKey: "ScriptToPodFolder") as? String
        let around = Bundle.main.bundleURL.deletingLastPathComponent()
        return [built.map { URL(fileURLWithPath: $0) }, around].compactMap { $0 }.first {
            FileManager.default.fileExists(atPath: $0.appendingPathComponent("server/scripttopod.py").path)
        }
    }

    /// Returns when the service answers. macOS may first ask the user for the folder, so there is no time limit.
    func ready() async throws {
        if await answers() { return }
        guard let folder = Service.folder else {
            throw Problem("The ScriptToPod folder is not where it was. Run mac/build.sh in it once more.")
        }
        let process = try start(in: folder)
        self.process = process
        while !(await answers()) {
            guard process.isRunning else { throw Problem(Service.lastWords()) }
            try await Task.sleep(nanoseconds: 150_000_000)
        }
    }

    private func start(in folder: URL) throws -> Process {
        FileManager.default.createFile(atPath: Service.log.path, contents: nil)
        let output = try FileHandle(forWritingTo: Service.log)
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
        process.arguments = [folder.appendingPathComponent("server/scripttopod.py").path, "--app"]
        process.currentDirectoryURL = folder
        // Apps from the Dock do not get the settings of the Terminal: where Homebrew is, and UTF-8.
        var environment = ProcessInfo.processInfo.environment
        environment["PATH"] = "/opt/homebrew/bin:/usr/local/bin:" + (environment["PATH"] ?? "/usr/bin:/bin:/usr/sbin:/sbin")
        environment["PYTHONUTF8"] = "1"
        process.environment = environment
        process.standardInput = input
        process.standardOutput = output
        process.standardError = output
        try process.run()
        return process
    }

    private func answers() async -> Bool {
        let request = URLRequest(url: Service.address.appendingPathComponent("api/health"), timeoutInterval: 5)
        guard let (data, _) = try? await URLSession.shared.data(for: request),
            let health = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else { return false }
        return health["ok"] as? Bool == true && health["home"] != nil
    }

    private static func lastWords() -> String {
        let text = (try? String(contentsOf: log, encoding: .utf8)) ?? ""
        return text.split(separator: "\n").suffix(4).joined(separator: "\n")
    }
}

struct Problem: LocalizedError {
    let errorDescription: String?
    init(_ text: String) { errorDescription = text }
}
