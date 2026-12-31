// The window with the page, and what a page cannot do in it by itself: open and save dialogs, printing, quitting.
import AppKit
import WebKit

@MainActor
final class Host: NSObject, NSApplicationDelegate {
    private let service = Service()
    private var window: NSWindow!
    private var view: WKWebView!
    private var pageColour: NSKeyValueObservation?
    private var folder: URL?  // another app or the Finder opened it, and the page does not show it yet

    func applicationDidFinishLaunching(_: Notification) {
        makeWindow()
        Task {
            do {
                try await service.ready()
                view.load(URLRequest(url: Service.address))
            } catch {
                ask("Papercut could not start", error.localizedDescription, ["Quit"])
                exit(1)
            }
        }
    }

    func application(_: NSApplication, open urls: [URL]) {
        folder = urls.first { $0.hasDirectoryPath }
        Task { await showFolder() }
    }

    /// At the start the page is not there yet, then showPage() comes back to it.
    private func showFolder() async {
        guard let path = folder?.path, view != nil, !view.isHidden else { return }
        folder = nil
        do {
            _ = try await view.callAsyncJavaScript("window.scripttopod.showFolder(path)", arguments: ["path": path], contentWorld: .page)
        } catch {
            ask("The folder could not be opened", error.localizedDescription, ["OK"])
        }
    }

    @objc func importScript() {
        view.evaluateJavaScript("document.getElementById('importInput')?.click()")
    }

    private func makeWindow() {
        let settings = WKWebViewConfiguration()
        settings.mediaTypesRequiringUserActionForPlayback = []
        // WebKit leaves window.print() to the app
        let print = """
            window.print = () => webkit.messageHandlers.print.postMessage(null);
            document.head.append(Object.assign(document.createElement("style"), { textContent: String.raw`\(Host.printStyle)` }));
            """
        settings.userContentController.addUserScript(WKUserScript(source: print, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        settings.userContentController.add(self, name: "print")
        view = WKWebView(frame: .zero, configuration: settings)
        view.navigationDelegate = self
        view.uiDelegate = self

        let screen = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1440, height: 900)
        let size = NSSize(width: min(1400, screen.width - 60), height: min(900, screen.height - 60))
        window = NSWindow(
            contentRect: NSRect(origin: .zero, size: size), styleMask: [.titled, .closable, .resizable, .miniaturizable],
            backing: .buffered, defer: false)
        window.title = "Papercut"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.backgroundColor = lastPageColour()
        view.isHidden = true  // until the page is there, so that nothing flashes
        pageColour = view.observe(\.underPageBackgroundColor) { [weak self] _, _ in
            Task { @MainActor in
                guard let self, !self.view.isHidden else { return }
                await self.followPageColour()
            }
        }
        window.minSize = NSSize(width: 720, height: 560)
        window.contentView = view
        window.delegate = self
        window.center()
        window.setFrameAutosaveName("main")
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    /// Shows the page once it has its scripts and its look.
    private func showPage() async {
        // Not later than after two seconds: then something is wrong, and the page may say what.
        let ready = "for (let i = 0; i < 100 && !window.scripttopod; i++) await new Promise((done) => setTimeout(done, 20))"
        _ = try? await view.callAsyncJavaScript(ready, contentWorld: .page)
        await followPageColour()
        view.isHidden = false
        window.makeFirstResponder(view)
        await showFolder()
    }

    /// The title bar has the colour of the page, also after a change between light and dark.
    /// It asks the page: right after the start, underPageBackgroundColor is still a colour of the system.
    private func followPageColour() async {
        let ask = "return getComputedStyle(document.body).backgroundColor.match(/\\d+/g).slice(0, 3).map((part) => part / 255)"
        guard let c = try? await view.callAsyncJavaScript(ask, contentWorld: .page) as? [Double], c.count == 3 else { return }
        window.backgroundColor = NSColor(srgbRed: c[0], green: c[1], blue: c[2], alpha: 1)
        UserDefaults.standard.set(c, forKey: "pageColour")
    }

    private func lastPageColour() -> NSColor {
        let saved = UserDefaults.standard.array(forKey: "pageColour") as? [Double]
        let c = saved?.count == 3 ? saved! : [0.086, 0.086, 0.078]  // the first time: --surface of the dark look
        return NSColor(srgbRed: c[0], green: c[1], blue: c[2], alpha: 1)
    }

    @discardableResult
    private func ask(_ title: String, _ text: String, _ buttons: [String]) -> NSApplication.ModalResponse {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = text
        for button in buttons { alert.addButton(withTitle: button) }
        return alert.runModal()
    }

    // ----- quitting -----
    func applicationShouldTerminate(_: NSApplication) -> NSApplication.TerminateReply {
        Task { NSApp.reply(toApplicationShouldTerminate: await mayQuit()) }
        return .terminateLater
    }

    /// Saves the scripts first, and asks if something would be lost.
    private func mayQuit() async -> Bool {
        let answer = try? await view.callAsyncJavaScript("return await window.scripttopod?.leave()", contentWorld: .page)
        guard let state = answer as? [String: Any] else { return true }  // the page never got as far as the scripts
        if state["saved"] as? Bool == false {
            let text = "The service does not answer. Changes since the last time it said “Saved” are lost if you quit."
            return ask("Your last changes are not saved", text, ["Go back", "Quit anyway"]) == .alertSecondButtonReturn
        }
        if state["busy"] as? Bool == true {
            let text = "A transcription, import or export is running and would stop. A folder in the queue goes on the next time you open the app."
            return ask("Papercut is still working", text, ["Keep working", "Quit"]) == .alertSecondButtonReturn
        }
        return true
    }

    // ----- printing -----
    /// What src/style/print.css needs to come out right in WebKit:
    /// - It prints 1.25 instead of 1.333 pixels per point. Without the zoom the lines are wider than on screen, and
    ///   the pages no longer end where the app shows it. A page is 1052 of these pixels: 1122.1333 before the zoom.
    /// - It ignores page breaks beside the text and at rows of a table. So every sheet gets its place by its number (--i),
    ///   and the empty row above a page has one line that is as high as the margin, which moves to the next page in one piece.
    private static let printStyle = #"""
        @media print {
          html { zoom: 0.9375; }
          .sheet { position: absolute; left: 0; right: 0; top: calc(var(--i) * 1122.1333px) !important; }
          .sheet + .sheet { break-before: auto; }
          .prose tr.pageSpace { height: 0; break-before: auto; break-inside: auto; }
          .prose tr.pageSpace::before {
            display: table-cell; content: "\00a0"; height: auto; float: none; border: 0;
            font-size: 1px; line-height: 88px; padding: calc(var(--space) - 172px) 0 0;
          }
        }
        """#

    @objc func printScript() {
        let paper = NSPrintInfo.shared.copy() as! NSPrintInfo
        paper.paperSize = NSSize(width: 595.28, height: 841.89)  // A4; the margins come from src/style/print.css
        let work = view.printOperation(with: paper)
        work.view?.frame = view.bounds  // without a size WebKit prints nothing
        work.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
    }
}

extension Host: NSWindowDelegate {
    /// One window, so closing it is quitting. The question comes while the window is still there.
    func windowShouldClose(_: NSWindow) -> Bool {
        NSApp.terminate(nil)
        return false
    }
}

extension Host: WKScriptMessageHandler {
    func userContentController(_: WKUserContentController, didReceive _: WKScriptMessage) { printScript() }
}

extension Host: WKNavigationDelegate {
    /// Only the app itself opens here. Exports are saved, other links go to the browser.
    func webView(_: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        if action.shouldPerformDownload { return .download }
        guard let url = action.request.url else { return .cancel }
        if url.host == Service.address.host, url.port == Service.address.port { return .allow }
        if ["http", "https", "mailto"].contains(url.scheme) { NSWorkspace.shared.open(url) }
        return .cancel
    }

    func webView(_: WKWebView, didFinish _: WKNavigation!) {
        Task { await showPage() }
    }

    func webView(_: WKWebView, navigationAction _: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }

    func webViewWebContentProcessDidTerminate(_ view: WKWebView) { view.reload() }
}

extension Host: WKDownloadDelegate {
    func download(_: WKDownload, decideDestinationUsing _: URLResponse, suggestedFilename name: String) async -> URL? {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        guard await panel.beginSheetModal(for: window) == .OK, let target = panel.url else { return nil }
        try? FileManager.default.removeItem(at: target)  // the dialog has asked; WebKit does not replace files
        return target
    }

    func download(_: WKDownload, didFailWithError error: Error, resumeData _: Data?) {
        if (error as? URLError)?.code != .cancelled { ask("The file was not saved", error.localizedDescription, ["OK"]) }
    }
}

extension Host: WKUIDelegate {
    func webView(_: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame _: WKFrameInfo) async -> [URL]? {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        return await panel.beginSheetModal(for: window) == .OK ? panel.urls : nil
    }
}
