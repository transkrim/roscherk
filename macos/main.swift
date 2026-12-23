import Cocoa
import WebKit
import UniformTypeIdentifiers
import PDFKit

@MainActor
final class Roscherk: NSObject, NSApplicationDelegate, NSWindowDelegate,
                     WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    private var window: NSWindow!
    private var web: WKWebView!
    private var changed = false
    private var saving = false
    private var name = ""
    private var payload: Data?
    private let test = CommandLine.arguments.contains("--self-test")
    private var testedExport = false
    private let editor = Bundle.main.url(forResource: "editor", withExtension: "html")!

    func applicationDidFinishLaunching(_ note: Notification) {
        installMenu()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self, name: "roscherk")
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self

        let screen = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1240, height: 820)
        let rect = NSRect(x: 0, y: 0, width: min(1280, screen.width - 36),
                         height: min(820, screen.height - 56))
        window = NSWindow(contentRect: rect, styleMask: [.titled, .resizable, .closable, .miniaturizable],
                          backing: .buffered, defer: false)
        window.title = "Росчерк — Подпись PDF"
        window.contentMinSize = NSSize(width: 840, height: 520)
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.contentView = web
        window.center()
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(web)
        if !test { NSApp.activate(ignoringOtherApps: true) }
        web.loadFileURL(editor, allowingReadAccessTo: editor)
        if test {
            DispatchQueue.main.asyncAfter(deadline: .now() + 45) {
                print("WebKit self-test timeout")
                exit(1)
            }
        }
    }

    private func installMenu() {
        let menu = NSMenu()
        func add(_ title: String) -> NSMenu {
            let submenu = NSMenu(title: title)
            menu.addItem(withTitle: title, action: nil, keyEquivalent: "").submenu = submenu
            return submenu
        }
        let app = add("Росчерк")
        app.addItem(withTitle: "О программе", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Скрыть Росчерк", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "Завершить Росчерк", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let file = add("Файл")
        file.addItem(withTitle: "Закрыть окно", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let edit = add("Правка")
        for (title, action, key) in [("Вырезать","cut:","x"), ("Скопировать","copy:","c"),
                                    ("Вставить","paste:","v"), ("Выделить всё","selectAll:","a")] {
            edit.addItem(withTitle: title, action: NSSelectorFromString(action), keyEquivalent: key)
        }
        let windows = add("Окно")
        windows.addItem(withTitle: "Свернуть", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: "Масштаб", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        NSApp.windowsMenu = windows
        NSApp.mainMenu = menu
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        let local = url?.isFileURL == true && url?.standardizedFileURL.path == editor.standardizedFileURL.path
        decisionHandler(local && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping @MainActor @Sendable ([URL]?) -> Void) {
        guard frame.isMainFrame else { completionHandler(nil); return }
        let panel = NSOpenPanel()
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        panel.allowedContentTypes = [.pdf, .jpeg, .png, .webP, .bmp]
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.webView === web,
              let command = message.body as? String, !saving else { return }
        if test && command.hasPrefix("test:") {
            print("WebKit \(command), exported PDF verified: \(testedExport)")
            exit(command == "test:OK" && testedExport ? 0 : 1)
        }
        if command == "dirty" || command == "clean" {
            changed = command == "dirty"
        } else if command.hasPrefix("begin:") {
            name = (String(command.dropFirst(6)) as NSString).lastPathComponent
            payload = Data()
        } else if command.hasPrefix("data:") {
            guard let block = Data(base64Encoded: String(command.dropFirst(5))) else {
                payload = nil
                return
            }
            payload?.append(block)
        } else if command == "end" {
            guard let bytes = payload, !bytes.isEmpty,
                  name.hasSuffix(".pdf") || name.hasSuffix(".png") else {
                finish("error")
                return
            }
            payload = nil
            saving = true
            if test {
                let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".pdf")
                defer { try? FileManager.default.removeItem(at: url) }
                do {
                    try bytes.write(to: url, options: .withoutOverwriting)
                    let pdf = PDFDocument(url: url)
                    testedExport = pdf?.pageCount == 2 && pdf?.page(at: 0)?.string?.contains("Заявление") == true
                    finish(testedExport ? "ok" : "error")
                } catch { finish("error") }
                return
            }
            chooseDestination(bytes)
        }
    }

    private func chooseDestination(_ data: Data) {
        let panel = NSSavePanel()
        panel.title = "Сохранить новую копию"
        panel.allowedContentTypes = [name.hasSuffix(".pdf") ? .pdf : .png]
        panel.nameFieldStringValue = name
        panel.canCreateDirectories = true
        panel.beginSheetModal(for: window) { [self] response in
            guard response == .OK, let url = panel.url else { finish("cancel"); return }
            if FileManager.default.fileExists(atPath: url.path) {
                let warning = NSAlert()
                warning.messageText = "Выберите другое имя"
                warning.informativeText = "Программа сохраняет копию в новый файл."
                warning.beginSheetModal(for: window) { _ in self.chooseDestination(data) }
                return
            }
            do {
                try data.write(to: url, options: .withoutOverwriting)
                finish("ok")
            } catch { finish("error") }
        }
    }

    private func finish(_ result: String) {
        saving = false
        web.evaluateJavaScript("window.dispatchEvent(new CustomEvent('roscherk-save',{detail:'\(result)'}))",
                               completionHandler: nil)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard test else { return }
        guard let url = Bundle.main.url(forResource: "self-test", withExtension: "js"),
              let script = try? String(contentsOf: url, encoding: .utf8) else { exit(1) }
        webView.evaluateJavaScript("void " + script) { _, error in
            if let error = error { print(error); exit(1) }
        }
    }

    private func canClose() -> Bool {
        if saving { return false }
        guard changed else { return true }
        let alert = NSAlert()
        alert.messageText = "Закрыть без сохранения?"
        alert.informativeText = "В документе есть несохранённые изменения."
        alert.addButton(withTitle: "Вернуться")
        alert.addButton(withTitle: "Закрыть")
        if alert.runModal() != .alertSecondButtonReturn { return false }
        changed = false
        return true
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool { canClose() }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        canClose() ? .terminateNow : .terminateCancel
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

@main
struct Launcher {
    @MainActor static func main() {
        let app = NSApplication.shared
        let delegate = Roscherk()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) { app.run() }
    }
}
