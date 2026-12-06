// SPDX-License-Identifier: MIT
// Native macOS Menu Bar Host Controller & App Launcher (compiled via swiftc on macOS)
import Cocoa
import Foundation

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var statusItem: NSStatusItem!
    private var statusMenuItem: NSMenuItem!
    private var copyHttpsItem: NSMenuItem!
    private var copyHttpItem: NSMenuItem!
    private var timer: Timer?
    private let bmsRoot: String?

    init(bmsRoot: String?) {
        self.bmsRoot = bmsRoot
        super.init()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)

        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = statusItem.button {
            if let iconPath = Bundle.main.path(forResource: "AppIcon", ofType: "icns"),
               let img = NSImage(contentsOfFile: iconPath) {
                img.size = NSSize(width: 18, height: 18)
                button.image = img
            } else {
                button.title = "BMS"
            }
            button.toolTip = "BMS SEO Portal"
        }

        let menu = NSMenu()
        statusMenuItem = NSMenuItem(title: "Status: Checking...", action: nil, keyEquivalent: "")
        statusMenuItem.isEnabled = false
        menu.addItem(statusMenuItem)
        menu.addItem(NSMenuItem.separator())

        menu.addItem(withTitle: "Open BMS Desktop App", action: #selector(openApp), keyEquivalent: "o")
        menu.addItem(withTitle: "Open Admin Panel (/admin)", action: #selector(openAdmin), keyEquivalent: "a")

        copyHttpsItem = NSMenuItem(title: "Copy Office HTTPS (https://bms.local:3443)", action: #selector(copyHttpsUrl), keyEquivalent: "")
        copyHttpItem = NSMenuItem(title: "Copy Office HTTP URL", action: #selector(copyHttpUrl), keyEquivalent: "")
        menu.addItem(copyHttpsItem)
        menu.addItem(copyHttpItem)

        if bmsRoot != nil {
            menu.addItem(NSMenuItem.separator())
            menu.addItem(withTitle: "Start All Services", action: #selector(startServices), keyEquivalent: "")
            menu.addItem(withTitle: "Restart All Services", action: #selector(restartServices), keyEquivalent: "")
            menu.addItem(withTitle: "Stop All Services", action: #selector(stopServices), keyEquivalent: "")
            menu.addItem(NSMenuItem.separator())
            menu.addItem(withTitle: "View Server Logs", action: #selector(openLogs), keyEquivalent: "")
        }

        menu.addItem(NSMenuItem.separator())
        menu.addItem(withTitle: "Quit Menu Bar Icon", action: #selector(quitOnly), keyEquivalent: "q")
        statusItem.menu = menu

        refreshStatus()
        timer = Timer.scheduledTimer(timeInterval: 10.0, target: self, selector: #selector(refreshStatus), userInfo: nil, repeats: true)
    }

    private func runHostAction(_ action: String) {
        guard let root = bmsRoot else { return }
        let script = (root as NSString).appendingPathComponent("scripts/bms-host.sh")
        let task = Process()
        task.launchPath = "/bin/bash"
        task.arguments = [script, action]
        task.currentDirectoryPath = root
        try? task.run()
        task.waitUntilExit()
    }

    private func launchUrl(_ url: String) {
        let chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
        let edge = "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
        if FileManager.default.isExecutableFile(atPath: chrome) {
            let p = Process()
            p.launchPath = chrome
            p.arguments = ["--app=" + url]
            try? p.run()
        } else if FileManager.default.isExecutableFile(atPath: edge) {
            let p = Process()
            p.launchPath = edge
            p.arguments = ["--app=" + url]
            try? p.run()
        } else if let nsUrl = URL(string: url) {
            NSWorkspace.shared.open(nsUrl)
        }
    }

    @objc private func refreshStatus() {
        let appUp = checkHealth()
        let tlsUp = isPortOpen(port: 3443)
        let dbUp = isPortOpen(port: 5432)
        let lanIp = getPrimaryLanIp()

        statusMenuItem.title = String(format: "DB:%@ | App:%@ | TLS:%@", dbUp ? "UP" : "OFF", appUp ? "UP" : "OFF", tlsUp ? "UP" : "OFF")
        copyHttpItem.title = "Copy Office HTTP (http://\(lanIp):3000)"
        statusItem.button?.toolTip = "BMS SEO Portal (\(appUp ? "Online" : "Offline"))"
    }

    private func checkHealth() -> Bool {
        guard let url = URL(string: "http://127.0.0.1:3000/api/health") else { return false }
        var req = URLRequest(url: url)
        req.timeoutInterval = 1.2
        let sem = DispatchSemaphore(value: 0)
        var ok = false
        URLSession.shared.dataTask(with: req) { data, resp, _ in
            if let http = resp as? HTTPURLResponse, http.statusCode == 200,
               let data = data, let text = String(data: data, encoding: .utf8), text.contains("\"ok\"") {
                ok = true
            }
            sem.signal()
        }.resume()
        _ = sem.wait(timeout: .now() + 1.5)
        return ok
    }

    private func isPortOpen(port: UInt16) -> Bool {
        var addr = sockaddr_in()
        addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        addr.sin_family = sa_family_t(AF_INET)
        addr.sin_port = in_port_t(port).bigEndian
        inet_pton(AF_INET, "127.0.0.1", &addr.sin_addr)
        let fd = socket(AF_INET, SOCK_STREAM, 0)
        if fd < 0 { return false }
        defer { close(fd) }
        var tv = timeval(tv_sec: 0, tv_usec: 350000)
        setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, socklen_t(MemoryLayout<timeval>.size))
        let res = withUnsafePointer(to: &addr) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                connect(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
            }
        }
        return res == 0
    }

    private func getPrimaryLanIp() -> String {
        var address = "127.0.0.1"
        var ifaddr: UnsafeMutablePointer<ifaddrs>?
        if getifaddrs(&ifaddr) == 0, let first = ifaddr {
            defer { freeifaddrs(first) }
            var ptr: UnsafeMutablePointer<ifaddrs>? = first
            while let cur = ptr {
                let flags = Int32(cur.pointee.ifa_flags)
                if let sa = cur.pointee.ifa_addr, sa.pointee.sa_family == UInt8(AF_INET),
                   (flags & IFF_LOOPBACK) == 0 {
                    var hostname = [CChar](repeating: 0, count: Int(NI_MAXHOST))
                    getnameinfo(sa, socklen_t(sa.pointee.sa_len), &hostname, socklen_t(hostname.count), nil, 0, NI_NUMERICHOST)
                    let ip = String(cString: hostname)
                    if !ip.hasPrefix("169.254.") {
                        address = ip
                        if ip.hasPrefix("192.168.") { break }
                    }
                }
                ptr = cur.pointee.ifa_next
            }
        }
        return address
    }

    @objc private func openApp() {
        if bmsRoot != nil {
            DispatchQueue.global().async { self.runHostAction("open") }
        } else {
            launchUrl(readClientUrl())
        }
    }

    @objc private func openAdmin() {
        if bmsRoot != nil {
            DispatchQueue.global().async {
                self.runHostAction("start")
                DispatchQueue.main.async { self.launchUrl("http://localhost:3000/admin") }
            }
        } else {
            launchUrl(readClientUrl().trimmingCharacters(in: CharacterSet(charactersIn: "/")) + "/admin")
        }
    }

    @objc private func copyHttpsUrl() {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString("https://bms.local:3443", forType: .string)
    }

    @objc private func copyHttpUrl() {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString("http://\(getPrimaryLanIp()):3000", forType: .string)
    }

    @objc private func startServices() {
        DispatchQueue.global().async {
            self.runHostAction("start")
            DispatchQueue.main.async { self.refreshStatus() }
        }
    }

    @objc private func restartServices() {
        DispatchQueue.global().async {
            self.runHostAction("restart")
            DispatchQueue.main.async { self.refreshStatus() }
        }
    }

    @objc private func stopServices() {
        DispatchQueue.global().async {
            self.runHostAction("stop")
            DispatchQueue.main.async { self.refreshStatus() }
        }
    }

    @objc private func openLogs() {
        guard let root = bmsRoot else { return }
        let logPath = (root as NSString).appendingPathComponent("logs/server.log")
        NSWorkspace.shared.open(URL(fileURLWithPath: logPath))
    }

    @objc private func quitOnly() {
        NSApp.terminate(nil)
    }

    private func readClientUrl() -> String {
        let cfg = Bundle.main.bundleURL.deletingLastPathComponent().appendingPathComponent("bms-portal-url.txt")
        if let raw = try? String(contentsOf: cfg, encoding: .utf8) {
            let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty { return trimmed }
        }
        return "https://bms.local:3443"
    }
}

func resolveBmsRoot() -> String? {
    let fm = FileManager.default
    let home = fm.homeDirectoryForCurrentUser.path
    let candidates = [
        Bundle.main.bundleURL.deletingLastPathComponent().path,
        Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent().path,
        "/opt/bms",
        (home as NSString).appendingPathComponent("BMS"),
        (home as NSString).appendingPathComponent("Desktop/BMS")
    ]
    for dir in candidates {
        if fm.fileExists(atPath: (dir as NSString).appendingPathComponent("scripts/bms-host.sh")) {
            return dir
        }
    }
    return nil
}

let args = CommandLine.arguments
let bmsRoot = resolveBmsRoot()

if args.contains("--tray") {
    let app = NSApplication.shared
    let delegate = AppDelegate(bmsRoot: bmsRoot)
    app.delegate = delegate
    app.run()
} else if let root = bmsRoot {
    let task = Process()
    task.launchPath = "/bin/bash"
    task.arguments = [(root as NSString).appendingPathComponent("scripts/bms-host.sh"), "open"]
    task.currentDirectoryPath = root
    try? task.run()
    task.waitUntilExit()
} else {
    let customUrlArg = args.first(where: { $0.hasPrefix("--url=") })?.dropFirst(6)
    let urlStr = customUrlArg.map(String.init) ?? "https://bms.local:3443"
    let chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    let edge = "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
    let fm = FileManager.default
    if fm.isExecutableFile(atPath: chrome) {
        let p = Process(); p.launchPath = chrome; p.arguments = ["--app=" + urlStr]; try? p.run()
    } else if fm.isExecutableFile(atPath: edge) {
        let p = Process(); p.launchPath = edge; p.arguments = ["--app=" + urlStr]; try? p.run()
    } else if let u = URL(string: urlStr) {
        NSWorkspace.shared.open(u)
    }
}
