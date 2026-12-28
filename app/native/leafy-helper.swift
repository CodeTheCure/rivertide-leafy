// leafy-helper: Leafy's native macOS companion process.
//
// Speaks newline-delimited JSON over stdin/stdout (docs/ARCHITECTURE.md §3.7):
//   - reports fn (Globe) key transitions plus modifier state from a listen-only CGEventTap
//   - answers commands: ping, frontmostApp, paste, typeText, focusedText, mediaKey, checkAccess
//   - for Leafy Guide: frontmostWindow, axRead, axCheck, axPress, axRelease, watchInput
// It exits with code 0 when stdin closes, so it can never outlive the Electron app.
// Build with app/scripts/build-native.sh (Swift 5 language mode; see that script).

import ApplicationServices
import Cocoa

// MARK: - Constants

let protocolVersion = 1
let maxTextLength = 4000                           // focusedText truncation, in characters
let tapRetryInterval: TimeInterval = 5             // seconds between event-tap creation attempts
let activationDelayMicros: useconds_t = 120_000    // let the window server move key focus
let typeChunkLimit = 20                            // UTF-16 units per synthetic keystroke
let typeChunkDelayMicros: useconds_t = 4_000       // pause between keystrokes so apps keep up
let axMessagingTimeout: Float = 1.0                // seconds; a hung app must not block us
let virtualKeyV: CGKeyCode = 9                     // kVK_ANSI_V
let mediaKeySubtype: Int16 = 8                     // NX_SUBTYPE_AUX_CONTROL_BUTTONS
let mediaKeyDown = 0xA                             // NX_KEYDOWN
let mediaKeyUp = 0xB                               // NX_KEYUP

let maxTitleLength = 200                           // window titles, in characters
let maxLabelLength = 120                           // control names and help texts, in characters
let axReadBudget: TimeInterval = 2.0               // seconds to walk one window
let axMaxVisited = 4000                            // elements looked at per window
let axMaxControls = 400                            // controls reported per window
let axMaxDepth = 60
let axLabelSearchLimit = 12                        // descendants searched for a control's text
let webTreeWaitMicros: useconds_t = 150_000        // between checks while a browser builds its tree
let webTreeWaitTries = 6
let inputPollInterval: TimeInterval = 0.05         // seconds between input-counter checks
let pointerMoveThreshold: CGFloat = 40             // points; smaller moves are a resting hand

/// NX_KEYTYPE_* codes from IOKit/hidsystem/ev_keymap.h.
let mediaKeyCodes: [String: Int] = [
    "playpause": 16, "next": 17, "previous": 18, "mute": 7, "volumeUp": 0, "volumeDown": 1,
]

/// Key codes of modifier keys other than fn (command, shift, caps lock, option, control; left and
/// right). Their flagsChanged events can carry a stale secondaryFn bit (e.g. while an arrow key is
/// held), so they may end an fn press but never start one.
let nonFnModifierKeyCodes: Set<Int64> = [54, 55, 56, 57, 58, 59, 60, 61, 62]

// MARK: - Output (every stdout write goes through one serial queue)

let outputQueue = DispatchQueue(label: "org.codethecure.leafy.helper.stdout")

func emit(_ message: [String: Any]) {
    guard JSONSerialization.isValidJSONObject(message),
          let json = try? JSONSerialization.data(withJSONObject: message, options: [.withoutEscapingSlashes])
    else {
        FileHandle.standardError.write(Data("leafy-helper: dropped unserializable message\n".utf8))
        return
    }
    outputQueue.async {
        do {
            try FileHandle.standardOutput.write(contentsOf: json + Data([0x0A]))
        } catch {
            exit(0) // The app closed our stdout: nobody is listening any more.
        }
    }
}

func emitLog(_ level: String, _ message: String) {
    emit(["type": "log", "level": level, "message": message])
}

/// Returns `message` with the request id attached (when the request carried one).
func tagged(_ message: [String: Any], id: Any?) -> [String: Any] {
    guard let id else { return message }
    return message.merging(["id": id]) { _, new in new }
}

// MARK: - fn key monitoring

/// Owns the listen-only event tap. It lives for the whole process (the global `keyMonitor`) and is
/// handed to the C callback as an unretained `userInfo` pointer, so the callback can re-enable the
/// tap after the system disables it.
final class KeyMonitor {
    private var tap: CFMachPort?
    private var isFnDown = false
    private var retryTimer: Timer?

    /// Creates the tap now, or retries every few seconds until permission is granted. Never exits:
    /// granting Accessibility / Input Monitoring later must work without restarting the helper.
    func start() {
        guard !installTap() else { return }
        emitLog("warn", "cannot create event tap (grant Accessibility / Input Monitoring); retrying every \(Int(tapRetryInterval)) s")
        retryTimer = Timer.scheduledTimer(withTimeInterval: tapRetryInterval, repeats: true) { [weak self] timer in
            guard let self, self.installTap() else { return }
            timer.invalidate()
            self.retryTimer = nil
            emitLog("info", "event tap created")
        }
    }

    private func installTap() -> Bool {
        guard let port = CGEvent.tapCreate(
            tap: .cgSessionEventTap,
            place: .headInsertEventTap,
            options: .listenOnly,
            eventsOfInterest: CGEventMask(1 << CGEventType.flagsChanged.rawValue),
            callback: keyTapCallback,
            userInfo: Unmanaged.passUnretained(self).toOpaque()
        ) else { return false }
        let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, port, 0)
        CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
        CGEvent.tapEnable(tap: port, enable: true)
        tap = port
        return true
    }

    /// Runs on the main run loop for every tapped event.
    func handle(type: CGEventType, event: CGEvent) {
        switch type {
        case .tapDisabledByTimeout:
            reenable(reason: "timeout")
        case .tapDisabledByUserInput:
            reenable(reason: "user input")
        case .flagsChanged:
            let keyCode = event.getIntegerValueField(.keyboardEventKeycode)
            let hasFn = event.flags.contains(.maskSecondaryFn)
            update(isFnDown: hasFn && (isFnDown || !nonFnModifierKeyCodes.contains(keyCode)), flags: event.flags)
        default:
            break
        }
    }

    private func reenable(reason: String) {
        guard let tap else { return }
        CGEvent.tapEnable(tap: tap, enable: true)
        emitLog("warn", "event tap re-enabled after \(reason)")
        // An fn release may have been missed while the tap was off; resynchronise from live state.
        let flags = CGEventSource.flagsState(.combinedSessionState)
        if isFnDown && !flags.contains(.maskSecondaryFn) {
            update(isFnDown: false, flags: flags)
        }
    }

    private func update(isFnDown next: Bool, flags: CGEventFlags) {
        guard next != isFnDown else { return } // de-duplicate: only real transitions are reported
        isFnDown = next
        emit([
            "type": "key",
            "key": "fn",
            "down": next,
            "mods": [
                "ctrl": flags.contains(.maskControl),
                "shift": flags.contains(.maskShift),
                "alt": flags.contains(.maskAlternate),
                "cmd": flags.contains(.maskCommand),
            ],
            "t": Int((ProcessInfo.processInfo.systemUptime * 1000).rounded()), // ms since boot
        ])
    }
}

/// C-compatible tap callback. It cannot capture context, so the monitor arrives via `userInfo`.
func keyTapCallback(
    proxy: CGEventTapProxy, type: CGEventType, event: CGEvent, userInfo: UnsafeMutableRawPointer?
) -> Unmanaged<CGEvent>? {
    if let userInfo {
        Unmanaged<KeyMonitor>.fromOpaque(userInfo).takeUnretainedValue().handle(type: type, event: event)
    }
    // A listen-only tap passes the event through untouched. passUnretained: we never own it.
    return Unmanaged.passUnretained(event)
}

// MARK: - Commands

struct CommandError: Error {
    let message: String
}

func requireAccessibility() throws {
    guard AXIsProcessTrusted() else { throw CommandError(message: "accessibility-missing") }
}

/// Runs `work` on the main thread, where AppKit keeps state such as the frontmost app current.
func onMain<T>(_ work: () -> T) -> T {
    Thread.isMainThread ? work() : DispatchQueue.main.sync(execute: work)
}

func runCommand(_ cmd: String, _ message: [String: Any]) throws -> [String: Any] {
    switch cmd {
    case "ping": return ["pong": true]
    case "frontmostApp": return try frontmostApp()
    case "paste": return try paste(bundleId: message["bundleId"] as? String)
    case "typeText": return try typeText(message["text"])
    case "focusedText": return try focusedText()
    case "mediaKey": return try mediaKey(message["key"])
    case "checkAccess": return ["accessibility": AXIsProcessTrusted()]
    case "frontmostWindow": return try frontmostWindow()
    case "axRead": return try axRead(pid: message["pid"])
    case "axCheck": return try axCheck(message)
    case "axPress": return try axPress(message)
    case "axRelease": return axRelease()
    case "watchInput": return watchInput(message["on"])
    default: throw CommandError(message: "unknown command: \(cmd)")
    }
}

func frontmostApp() throws -> [String: Any] {
    let info: [String: Any]? = onMain {
        guard let app = NSWorkspace.shared.frontmostApplication else { return nil }
        return [
            "name": app.localizedName ?? "",
            "bundleId": app.bundleIdentifier ?? "",
            "pid": Int(app.processIdentifier),
        ]
    }
    guard let info else { throw CommandError(message: "no frontmost application") }
    return info
}

func paste(bundleId: String?) throws -> [String: Any] {
    try requireAccessibility()
    if let bundleId, !bundleId.isEmpty, activateIfInBackground(bundleId: bundleId) {
        usleep(activationDelayMicros)
    }
    try postKeystroke(virtualKeyV, flags: .maskCommand)
    return [:]
}

/// Activates the app if it is running but not frontmost. Returns true when activation was requested.
func activateIfInBackground(bundleId: String) -> Bool {
    onMain {
        guard let target = NSRunningApplication.runningApplications(withBundleIdentifier: bundleId).first
        else { return false }
        let front = NSWorkspace.shared.frontmostApplication
        guard front?.processIdentifier != target.processIdentifier else { return false }
        // macOS 14+ uses cooperative activation: borrow the active app's activation context.
        if #available(macOS 14.0, *), let front, target.activate(from: front, options: []) {
            return true
        }
        return target.activate(options: [.activateIgnoringOtherApps])
    }
}

/// Posts a key down/up pair with exactly `flags`, so physically held keys (fn, ctrl) don't leak in.
func postKeystroke(_ key: CGKeyCode, flags: CGEventFlags) throws {
    let source = CGEventSource(stateID: .hidSystemState)
    guard let down = CGEvent(keyboardEventSource: source, virtualKey: key, keyDown: true),
          let up = CGEvent(keyboardEventSource: source, virtualKey: key, keyDown: false)
    else { throw CommandError(message: "could not create keyboard event") }
    down.flags = flags
    up.flags = flags
    down.post(tap: .cghidEventTap)
    up.post(tap: .cghidEventTap)
}

func typeText(_ value: Any?) throws -> [String: Any] {
    guard let text = value as? String else {
        throw CommandError(message: "typeText requires a string \"text\"")
    }
    try requireAccessibility()
    let source = CGEventSource(stateID: .hidSystemState)
    for chunk in typingChunks(text, limit: typeChunkLimit) {
        try postUnicode(chunk, source: source)
        usleep(typeChunkDelayMicros)
    }
    return [:]
}

/// Splits text into chunks of at most `limit` UTF-16 units. Chunks break between grapheme clusters
/// (and, for a cluster longer than `limit`, between scalars) so no character is cut in half.
func typingChunks(_ text: String, limit: Int) -> [[UniChar]] {
    let pieces: [[UniChar]] = text.flatMap { character -> [[UniChar]] in
        let units = Array(String(character).utf16)
        return units.count <= limit ? [units] : character.unicodeScalars.map { Array(String($0).utf16) }
    }
    return pieces.reduce(into: [[UniChar]]()) { chunks, piece in
        if let last = chunks.last, last.count + piece.count <= limit {
            chunks[chunks.count - 1] = last + piece
        } else {
            chunks.append(piece)
        }
    }
}

func postUnicode(_ units: [UniChar], source: CGEventSource?) throws {
    guard let down = CGEvent(keyboardEventSource: source, virtualKey: 0, keyDown: true),
          let up = CGEvent(keyboardEventSource: source, virtualKey: 0, keyDown: false)
    else { throw CommandError(message: "could not create keyboard event") }
    for event in [down, up] {
        event.flags = [] // never inherit modifiers the user is still holding
        event.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units)
        event.post(tap: .cghidEventTap)
    }
}

func focusedText() throws -> [String: Any] {
    try requireAccessibility()
    let empty: [String: Any] = ["role": "", "value": "", "selectedText": ""]
    guard let focused = axElement(AXUIElementCreateSystemWide(), kAXFocusedUIElementAttribute) else {
        return empty
    }
    let role = axString(focused, kAXRoleAttribute)
    // Password fields: report the role only, never their contents.
    let isSecure = role == kAXSecureTextFieldSubrole || axString(focused, kAXSubroleAttribute) == kAXSecureTextFieldSubrole
    guard !isSecure else { return empty.merging(["role": role]) { _, new in new } }
    return [
        "role": role,
        "value": String(axString(focused, kAXValueAttribute).prefix(maxTextLength)),
        "selectedText": String(axString(focused, kAXSelectedTextAttribute).prefix(maxTextLength)),
    ]
}

func axElement(_ element: AXUIElement, _ attribute: String) -> AXUIElement? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, attribute as CFString, &value) == .success,
          let value, CFGetTypeID(value) == AXUIElementGetTypeID()
    else { return nil }
    return (value as! AXUIElement) // safe: the CF type id was checked above
}

/// Reads a string attribute; missing or non-string attributes become "".
func axString(_ element: AXUIElement, _ attribute: String) -> String {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, attribute as CFString, &value) == .success else { return "" }
    return (value as? String) ?? ""
}

func mediaKey(_ value: Any?) throws -> [String: Any] {
    guard let name = value as? String, let code = mediaKeyCodes[name] else {
        throw CommandError(message: "mediaKey requires key: \(mediaKeyCodes.keys.sorted().joined(separator: "|"))")
    }
    try requireAccessibility()
    for state in [mediaKeyDown, mediaKeyUp] {
        guard let event = NSEvent.otherEvent(
            with: .systemDefined,
            location: .zero,
            modifierFlags: NSEvent.ModifierFlags(rawValue: UInt(state << 8)),
            timestamp: 0,
            windowNumber: 0,
            context: nil,
            subtype: mediaKeySubtype,
            data1: (code << 16) | (state << 8),
            data2: -1
        ), let cgEvent = event.cgEvent else {
            throw CommandError(message: "could not create media key event")
        }
        cgEvent.post(tap: .cghidEventTap)
    }
    return [:]
}

// MARK: - Leafy Guide: input watching

/// Notices that the person used the keyboard or mouse, without seeing what they did: it compares
/// the system's event counters, which hold numbers only. No keys, no positions leave this class.
/// Leafy presses controls through Accessibility, which creates no input events, so whatever is
/// counted here comes from the person. Main thread only.
final class InputWatcher {
    private static let kinds: [(name: String, types: [CGEventType])] = [
        ("key", [.keyDown]),
        ("click", [.leftMouseDown, .rightMouseDown, .otherMouseDown]),
        ("scroll", [.scrollWheel]),
    ]
    private var timer: Timer?
    private var counts: [UInt32] = []
    private var origin = CGPoint.zero
    private var hasSeenInput = false

    var isWatching: Bool { timer != nil }

    /// Starts (or restarts) from this moment: earlier input doesn't count.
    func start() {
        rebaseline()
        hasSeenInput = false
        guard timer == nil else { return }
        let timer = Timer(timeInterval: inputPollInterval, repeats: true) { [weak self] _ in self?.poll() }
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }

    func stop() {
        timer?.invalidate()
        timer = nil
    }

    /// True while the person hasn't touched anything since `start()`. Used right before a press.
    func isQuiet() -> Bool {
        isWatching && !hasSeenInput && changedKinds().isEmpty
    }

    private func poll() {
        let changed = changedKinds()
        guard !changed.isEmpty else { return }
        hasSeenInput = true
        rebaseline()
        changed.forEach { emit(["type": "input", "kind": $0]) }
    }

    private func changedKinds() -> [String] {
        let now = Self.readCounts()
        var changed = Self.kinds.indices.filter { now[$0] != counts[$0] }.map { Self.kinds[$0].name }
        let pointer = Self.pointer()
        if hypot(pointer.x - origin.x, pointer.y - origin.y) > pointerMoveThreshold { changed.append("move") }
        return changed
    }

    private func rebaseline() {
        counts = Self.readCounts()
        origin = Self.pointer()
    }

    private static func readCounts() -> [UInt32] {
        kinds.map { kind in
            kind.types.reduce(UInt32(0)) { $0 &+ CGEventSource.counterForEventType(.hidSystemState, eventType: $1) }
        }
    }

    private static func pointer() -> CGPoint {
        CGEvent(source: nil)?.location ?? .zero
    }
}

func watchInput(_ value: Any?) -> [String: Any] {
    let isOn = (value as? Bool) ?? false
    onMain { isOn ? inputWatcher.start() : inputWatcher.stop() }
    return ["watching": isOn]
}

// MARK: - Leafy Guide: reading and pressing controls

/// Controls worth pointing at. Everything else in the window is walked through but not reported.
let guideRoles: Set<String> = [
    kAXButtonRole, "AXLink", kAXCheckBoxRole, kAXRadioButtonRole, kAXPopUpButtonRole, kAXMenuButtonRole, kAXTextFieldRole,
    kAXTextAreaRole, kAXComboBoxRole, kAXDisclosureTriangleRole, kAXSliderRole, kAXMenuItemRole,
]
let pressableRoles: Set<String> = [
    kAXButtonRole, "AXLink", kAXCheckBoxRole, kAXRadioButtonRole, kAXPopUpButtonRole, kAXMenuButtonRole,
    kAXDisclosureTriangleRole, kAXMenuItemRole,
]
/// Second line of defence: the app refuses these too (app/src/main/guide/risk.ts).
let neverPressBundleIds: Set<String> = [
    "com.apple.systempreferences", "com.apple.SecurityAgent", "com.apple.UserNotificationCenter", "com.apple.loginwindow",
    "com.apple.Passwords", "com.apple.keychainaccess", "org.codethecure.leafy",
]
/// Browsers that build their page's accessibility tree only once an assistive app asks for it.
let chromiumBundleIds: Set<String> = [
    "com.google.Chrome", "com.google.Chrome.beta", "com.google.Chrome.canary", "org.chromium.Chromium", "com.microsoft.edgemac",
    "com.brave.Browser", "company.thebrowser.Browser", "com.vivaldi.Vivaldi", "com.operasoftware.Opera",
]
let webAreaRole = "AXWebArea"
let enhancedInterfaceAttribute = "AXEnhancedUserInterface"
let manualAccessibilityAttribute = "AXManualAccessibility"

/// One control as reported to the app. Field contents (AXValue) are never read into it.
struct ControlInfo {
    let role: String
    let subrole: String
    let label: String
    let hint: String
    let isEnabled: Bool
    let frame: CGRect

    var isSecure: Bool { role == kAXSecureTextFieldSubrole || subrole == kAXSecureTextFieldSubrole }

    func json(ref: Int, element: AXUIElement) -> [String: Any] {
        [
            "ref": ref, "role": role, "subrole": subrole, "label": label, "hint": hint, "secure": isSecure, "enabled": isEnabled,
            "pressable": !isSecure && pressableRoles.contains(role) && canPress(element),
            "x": Double(frame.minX), "y": Double(frame.minY), "width": Double(frame.width), "height": Double(frame.height),
        ]
    }
}

/// The last window read. Commands run one at a time on the command thread, which owns this.
struct GuideReading {
    let id: String
    let pid: pid_t
    let window: AXUIElement
    let elements: [AXUIElement]
}

var guideReading: GuideReading?
var guideReadCount = 0
/// Apps whose web accessibility was off until Leafy asked for it; switched back off on release.
var webAccessibilityTurnedOn: [(app: AXUIElement, attribute: String)] = []

func frontmostWindow() throws -> [String: Any] {
    let app = try frontmostApp()
    var title = ""
    if AXIsProcessTrusted(), let pid = app["pid"] as? Int,
       let window = axElement(AXUIElementCreateApplication(pid_t(pid)), kAXFocusedWindowAttribute) {
        title = String(axString(window, kAXTitleAttribute).prefix(maxTitleLength))
    }
    return app.merging(["title": title]) { _, new in new }
}

func axRead(pid value: Any?) throws -> [String: Any] {
    try requireAccessibility()
    guard let pid = value as? Int, pid > 0 else { throw CommandError(message: "axRead requires a \"pid\"") }
    let app = try frontmostApp()
    guard app["pid"] as? Int == pid else { throw CommandError(message: "other-app") }
    let element = AXUIElementCreateApplication(pid_t(pid))
    guard let window = axElement(element, kAXFocusedWindowAttribute) ?? axElement(element, kAXMainWindowAttribute) else {
        throw CommandError(message: "no-window")
    }
    var walk = WindowWalk(window: window)
    walk.run()
    if !walk.hasWebArea, turnOnWebAccessibility(element, bundleId: app["bundleId"] as? String ?? "") {
        for _ in 0..<webTreeWaitTries where !walk.hasWebArea {
            usleep(webTreeWaitMicros)
            walk = WindowWalk(window: window)
            walk.run()
        }
    }
    guideReadCount += 1
    let reading = GuideReading(id: String(guideReadCount), pid: pid_t(pid), window: window, elements: walk.found.map(\.element))
    guideReading = reading
    let frame = walk.windowFrame
    return [
        "snapshot": reading.id,
        "app": app,
        "window": [
            "title": String(axString(window, kAXTitleAttribute).prefix(maxTitleLength)),
            "x": Double(frame.minX), "y": Double(frame.minY), "width": Double(frame.width), "height": Double(frame.height),
        ],
        "controls": walk.found.enumerated().map { $1.info.json(ref: $0, element: $1.element) },
    ]
}

/// Walks one window in reading order, within a time and size budget.
struct WindowWalk {
    let window: AXUIElement
    let windowFrame: CGRect
    private(set) var found: [(element: AXUIElement, info: ControlInfo)] = []
    private(set) var hasWebArea = false

    init(window: AXUIElement) {
        self.window = window
        windowFrame = axFrame(window)
    }

    mutating func run() {
        let deadline = Date().addingTimeInterval(axReadBudget)
        var stack: [(element: AXUIElement, depth: Int)] = [(window, 0)]
        var visited = 0
        while let (element, depth) = stack.popLast(), visited < axMaxVisited, found.count < axMaxControls, Date() < deadline {
            visited += 1
            let role = axString(element, kAXRoleAttribute)
            if role == webAreaRole { hasWebArea = true }
            if guideRoles.contains(role) {
                let info = controlInfo(element, role: role)
                if !info.label.isEmpty, info.frame.width >= 1, info.frame.height >= 1 { found.append((element, info)) }
                // A field's children are its text: never look inside.
                if [kAXTextFieldRole, kAXTextAreaRole, kAXComboBoxRole].contains(role) || info.isSecure { continue }
            }
            if depth < axMaxDepth { stack.append(contentsOf: axChildren(element).reversed().map { ($0, depth + 1) }) }
        }
    }
}

func controlInfo(_ element: AXUIElement, role: String) -> ControlInfo {
    ControlInfo(
        role: role, subrole: axString(element, kAXSubroleAttribute), label: controlLabel(element, role: role),
        hint: tidy(axString(element, kAXHelpAttribute)), isEnabled: axBool(element, kAXEnabledAttribute) ?? true, frame: axFrame(element)
    )
}

/// The control's name: its title, description or visible caption. Never the contents of a field.
func controlLabel(_ element: AXUIElement, role: String) -> String {
    let own = [kAXTitleAttribute, kAXDescriptionAttribute].lazy.map { tidy(axString(element, $0)) }.first { !$0.isEmpty }
    if let own { return own }
    if let caption = axElement(element, kAXTitleUIElementAttribute), axString(caption, kAXRoleAttribute) == kAXStaticTextRole {
        let text = tidy(axString(caption, kAXValueAttribute))
        if !text.isEmpty { return text }
    }
    if [kAXTextFieldRole, kAXTextAreaRole, kAXComboBoxRole].contains(role) { return tidy(axString(element, kAXPlaceholderValueAttribute)) }
    guard pressableRoles.contains(role) else { return "" }
    return textInside(element)
}

/// Caption text drawn inside a button or link (common on web pages).
func textInside(_ element: AXUIElement) -> String {
    var queue = axChildren(element)
    var parts: [String] = []
    var looked = 0
    while !queue.isEmpty, looked < axLabelSearchLimit {
        let child = queue.removeFirst()
        looked += 1
        switch axString(child, kAXRoleAttribute) {
        case kAXStaticTextRole: parts.append(axString(child, kAXValueAttribute))
        case kAXImageRole: parts.append(axString(child, kAXDescriptionAttribute))
        case kAXGroupRole, "AXHeading": queue.append(contentsOf: axChildren(child))
        default: break
        }
    }
    return tidy(parts.joined(separator: " "))
}

func tidy(_ text: String) -> String {
    String(text.split(whereSeparator: \.isWhitespace).joined(separator: " ").prefix(maxLabelLength))
}

func axCheck(_ message: [String: Any]) throws -> [String: Any] {
    try requireAccessibility()
    let target = try guideTarget(message)
    let role = axString(target.element, kAXRoleAttribute)
    guard !role.isEmpty else { throw CommandError(message: "gone") }
    return controlInfo(target.element, role: role).json(ref: target.ref, element: target.element)
}

/// Presses one control, after checking again that it is the control the person was shown.
func axPress(_ message: [String: Any]) throws -> [String: Any] {
    try requireAccessibility()
    let target = try guideTarget(message)
    guard let role = message["role"] as? String, let label = message["label"] as? String, !label.isEmpty,
          let pid = message["pid"] as? Int, pid == Int(target.reading.pid)
    else { throw CommandError(message: "axPress requires pid, role and label") }
    let app = try frontmostApp()
    guard app["pid"] as? Int == pid else { throw CommandError(message: "other-app") }
    let bundleId = app["bundleId"] as? String ?? ""
    guard !neverPressBundleIds.contains(bundleId), pid != Int(getppid()) else { throw CommandError(message: "not-allowed") }
    let front = axElement(AXUIElementCreateApplication(target.reading.pid), kAXFocusedWindowAttribute)
    guard let front, CFEqual(front, target.reading.window) else { throw CommandError(message: "changed") }
    let currentRole = axString(target.element, kAXRoleAttribute)
    guard !currentRole.isEmpty else { throw CommandError(message: "gone") }
    let now = controlInfo(target.element, role: currentRole)
    guard now.role == role, now.label == label else { throw CommandError(message: "changed") }
    guard !now.isSecure, now.isEnabled, pressableRoles.contains(now.role), canPress(target.element) else {
        throw CommandError(message: "not-allowed")
    }
    guard onMain({ inputWatcher.isQuiet() }) else { throw CommandError(message: "interrupted") }
    switch AXUIElementPerformAction(target.element, kAXPressAction as CFString) {
    case .success: return ["result": "pressed"]
    // The app didn't answer in time, often because the press opened a dialog: we can't tell.
    case .cannotComplete: return ["result": "unclear"]
    default: throw CommandError(message: "not-allowed")
    }
}

func axRelease() -> [String: Any] {
    guideReading = nil
    webAccessibilityTurnedOn.forEach { AXUIElementSetAttributeValue($0.app, $0.attribute as CFString, kCFBooleanFalse) }
    webAccessibilityTurnedOn = []
    return [:]
}

func guideTarget(_ message: [String: Any]) throws -> (reading: GuideReading, element: AXUIElement, ref: Int) {
    guard let reading = guideReading, message["snapshot"] as? String == reading.id,
          let ref = message["ref"] as? Int, reading.elements.indices.contains(ref)
    else { throw CommandError(message: "gone") }
    return (reading, reading.elements[ref], ref)
}

/// Asks a Chromium or Electron app for its page's controls. False when that isn't needed or possible.
func turnOnWebAccessibility(_ app: AXUIElement, bundleId: String) -> Bool {
    let attribute = chromiumBundleIds.contains(bundleId) ? enhancedInterfaceAttribute : manualAccessibilityAttribute
    // Already on (VoiceOver, for example): it isn't ours to switch off later.
    guard axBool(app, attribute) != true else { return false }
    guard AXUIElementSetAttributeValue(app, attribute as CFString, kCFBooleanTrue) == .success else { return false }
    webAccessibilityTurnedOn.append((app, attribute))
    return true
}

func canPress(_ element: AXUIElement) -> Bool {
    var names: CFArray?
    guard AXUIElementCopyActionNames(element, &names) == .success else { return false }
    return (names as? [String])?.contains(kAXPressAction) ?? false
}

func axChildren(_ element: AXUIElement) -> [AXUIElement] {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, kAXChildrenAttribute as CFString, &value) == .success else { return [] }
    return (value as? [AXUIElement]) ?? []
}

func axBool(_ element: AXUIElement, _ attribute: String) -> Bool? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, attribute as CFString, &value) == .success else { return nil }
    return value as? Bool
}

/// Position and size in points from the top-left of the main display; zero when unknown.
func axFrame(_ element: AXUIElement) -> CGRect {
    var origin = CGPoint.zero
    var size = CGSize.zero
    guard let position = axValue(element, kAXPositionAttribute), AXValueGetValue(position, .cgPoint, &origin),
          let extent = axValue(element, kAXSizeAttribute), AXValueGetValue(extent, .cgSize, &size),
          [origin.x, origin.y, size.width, size.height].allSatisfy(\.isFinite)
    else { return .zero }
    return CGRect(origin: origin, size: size)
}

func axValue(_ element: AXUIElement, _ attribute: String) -> AXValue? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, attribute as CFString, &value) == .success,
          let value, CFGetTypeID(value) == AXValueGetTypeID()
    else { return nil }
    return (value as! AXValue) // safe: the CF type id was checked above
}

// MARK: - Request loop

func handleLine(_ line: String) {
    let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return }
    guard let object = try? JSONSerialization.jsonObject(with: Data(trimmed.utf8)),
          let message = object as? [String: Any]
    else {
        emit(["type": "error", "message": "malformed JSON line"])
        return
    }
    let id: Any? = message["id"].flatMap { ($0 is String || $0 is NSNumber) ? $0 : nil }
    guard let cmd = message["cmd"] as? String else {
        emit(tagged(["type": "error", "message": "missing \"cmd\""], id: id))
        return
    }
    do {
        let data = try runCommand(cmd, message)
        emit(tagged(["type": "result", "ok": true, "data": data], id: id))
    } catch {
        let reason = (error as? CommandError)?.message ?? String(describing: error)
        emit(tagged(["type": "error", "message": reason], id: id))
    }
}

// MARK: - Main

signal(SIGPIPE, SIG_IGN) // a closed stdout becomes a write error (handled in emit), not a crash
AXUIElementSetMessagingTimeout(AXUIElementCreateSystemWide(), axMessagingTimeout) // global AX timeout
emit(["type": "ready", "version": protocolVersion, "accessibility": AXIsProcessTrusted()])

let inputWatcher = InputWatcher()
let keyMonitor = KeyMonitor()
keyMonitor.start()

// Commands run one at a time on this background thread, so a slow command (typeText, AX reads)
// never stalls the event tap on the main run loop.
Thread.detachNewThread {
    while let line = readLine(strippingNewline: true) {
        handleLine(line)
    }
    // EOF: the app is gone or closed our stdin. Flush queued output, then exit cleanly.
    _ = axRelease()
    outputQueue.sync {}
    exit(0)
}

CFRunLoopRun()
