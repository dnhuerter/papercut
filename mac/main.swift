// Papercut as a Mac app: starts everything, and the menus.
import AppKit

@MainActor
func menus() -> NSMenu {
    func submenu(_ title: String, _ items: [(String, Selector, String)?]) -> NSMenuItem {
        let menu = NSMenu(title: title)
        for item in items {
            if let (name, action, key) = item {
                menu.addItem(withTitle: name, action: action, keyEquivalent: key)
            } else {
                menu.addItem(.separator())
            }
        }
        let entry = NSMenuItem()
        entry.submenu = menu
        return entry
    }
    let bar = NSMenu()
    bar.items = [
        submenu("Papercut", [
            ("About Papercut", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""), nil,
            ("Hide Papercut", #selector(NSApplication.hide(_:)), "h"),
            ("Quit Papercut", #selector(NSApplication.terminate(_:)), "q"),
        ]),
        submenu("File", [
            ("Import Script…", #selector(Host.importScript), "o"),
            ("Print…", #selector(Host.printScript), "p"),
            ("Close", #selector(NSWindow.performClose(_:)), "w"),
        ]),
        submenu("Edit", [
            ("Undo", Selector(("undo:")), "z"), ("Redo", Selector(("redo:")), "Z"), nil,
            ("Cut", #selector(NSText.cut(_:)), "x"), ("Copy", #selector(NSText.copy(_:)), "c"),
            ("Paste", #selector(NSText.paste(_:)), "v"), ("Select All", #selector(NSText.selectAll(_:)), "a"),
        ]),
        submenu("Window", [
            ("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"),
            ("Zoom", #selector(NSWindow.performZoom(_:)), ""),
        ]),
    ]
    return bar
}

MainActor.assumeIsolated {
    let app = NSApplication.shared
    let host = Host()  // the app does not keep its delegate, so it has to live here until the end
    app.setActivationPolicy(.regular)
    app.mainMenu = menus()
    app.delegate = host
    app.run()
}
