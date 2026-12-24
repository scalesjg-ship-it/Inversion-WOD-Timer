import AVFoundation
import ExpoModulesCore

/// Loudness only. The tap reads a buffer, keeps one number, and drops the buffer.
/// Nothing is written to a file and nothing is sent off the device.
@ExpoModule("BeatMeter")
public class BeatMeterModule: Module {
  private let meter = BeatMeter()

  @JS
  func describe() -> String {
    meter.describe()
  }

  @JS
  func begin(_ ask: Bool) async -> String {
    await meter.begin(ask: ask)
  }

  @JS
  func stop() {
    meter.stop()
  }

  @JS
  func level() -> Double {
    meter.level
  }
}

private final class BeatMeter: @unchecked Sendable {
  private let lock = NSLock()
  /// Engine, session, and the wanted flag change on this queue only.
  /// The audio tap still writes the level under `lock` and does not hop here.
  private let queue = DispatchQueue(label: "gym.beat-meter")
  private var engine: AVAudioEngine?
  private var wanted = false
  private var latest: Double = 0
  private var observers: [NSObjectProtocol] = []
  /// Starts currently in flight. Route changes those starts cause must not start again.
  private var sessionMute = 0
  /// One follow-up start after our own category change, if the engine never ran.
  private var categoryRetries = 0
  private var engineRunning = false
  private var savedCategory: AVAudioSession.Category?
  private var savedMode: AVAudioSession.Mode?
  private var savedOptions: AVAudioSession.CategoryOptions = []

  var level: Double {
    lock.lock()
    defer { lock.unlock() }
    return latest
  }

  func describe() -> String {
    let running = engineIsLive()
    return statusJson(listening: running)
  }

  /// iOS can stop the engine when another sound changes the session. The
  /// object is still here, so a stale "running" flag would never restart it.
  private func engineIsLive() -> Bool {
    lock.lock()
    let current = engine
    lock.unlock()
    let live = current?.isRunning == true
    if !live {
      lock.lock()
      engineRunning = false
      lock.unlock()
    }
    return live
  }

  func begin(ask: Bool) async -> String {
    if !meterAvailable() {
      return statusJson(listening: false, permission: "unavailable", detail: unavailableDetail())
    }
    let current = permissionName()
    if current != "granted" {
      if !ask || current == "denied" {
        return statusJson(listening: false, permission: current, detail: current == "denied" ? "denied" : "needs-permission")
      }
    }
    // Set this before the prompt. stop() during the prompt clears it, and the
    // check after the await must not start the engine anyway.
    setWanted(true)
    if current != "granted" {
      let allowed = await askPermission()
      if !isWanted() {
        return statusJson(listening: false, permission: permissionName(), detail: "stopped")
      }
      if !allowed {
        setWanted(false)
        return statusJson(listening: false, permission: "denied", detail: "denied")
      }
    }
    return queue.sync {
      if !self.isWanted() {
        return self.statusJson(listening: false, permission: "granted", detail: "stopped")
      }
      self.installObservers()
      let started = self.startEngine()
      if started {
        return self.statusJson(listening: true, permission: "granted", detail: "listening")
      }
      self.restoreSession()
      return self.statusJson(listening: false, permission: "granted", detail: "no-input")
    }
  }

  func stop() {
    queue.sync {
      self.setWanted(false)
      self.removeObservers()
      self.tearDownEngine()
      self.lock.lock()
      self.categoryRetries = 0
      self.lock.unlock()
      self.restoreSession()
    }
  }

  private func isWanted() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    return wanted
  }

  private func setWanted(_ value: Bool) {
    lock.lock()
    wanted = value
    if !value { latest = 0 }
    lock.unlock()
  }

  private func meterAvailable() -> Bool {
    #if os(tvOS)
    if #available(tvOS 17.0, *) {
      return true
    }
    return false
    #else
    return true
    #endif
  }

  private func unavailableDetail() -> String {
    #if os(tvOS)
    return "tvos-version"
    #else
    return "unavailable"
    #endif
  }

  private func permissionName() -> String {
    if #available(iOS 17.0, tvOS 17.0, *) {
      switch AVAudioApplication.shared.recordPermission {
      case .granted:
        return "granted"
      case .denied:
        return "denied"
      default:
        return "unknown"
      }
    }
    #if os(tvOS)
    return "unavailable"
    #else
    switch AVAudioSession.sharedInstance().recordPermission {
    case .granted:
      return "granted"
    case .denied:
      return "denied"
    default:
      return "unknown"
    }
    #endif
  }

  private func askPermission() async -> Bool {
    if #available(iOS 17.0, tvOS 17.0, *) {
      return await AVAudioApplication.requestRecordPermission()
    }
    #if os(tvOS)
    return false
    #else
    return await withCheckedContinuation { continuation in
      AVAudioSession.sharedInstance().requestRecordPermission { allowed in
        continuation.resume(returning: allowed)
      }
    }
    #endif
  }

  private func startEngine() -> Bool {
    muteSessionEvents()
    defer {
      DispatchQueue.main.async { [weak self] in
        self?.unmuteSessionEvents()
      }
    }
    tearDownEngine()
    let session = AVAudioSession.sharedInstance()
    guard session.isInputAvailable else { return false }
    var options: AVAudioSession.CategoryOptions = [.mixWithOthers]
    // The pod deploys to tvOS 15. This option exists only on tvOS 17, which is
    // also the first tvOS that can use a microphone.
    if #available(iOS 17.0, tvOS 17.0, *) {
      options.insert(.allowBluetoothHFP)
    }
    #if !os(tvOS)
    options.insert(.defaultToSpeaker)
    #endif
    do {
      rememberSession(session)
      try session.setCategory(.playAndRecord, mode: .default, options: options)
    } catch {
      return false
    }
    do {
      try session.setActive(true)
    } catch {
      return false
    }
    let next = AVAudioEngine()
    let input = next.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else { return false }
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
      // Audio render thread. Keep it to one loudness number. Do not hop to main.
      self?.consume(buffer)
    }
    next.prepare()
    do {
      try next.start()
    } catch {
      input.removeTap(onBus: 0)
      return false
    }
    lock.lock()
    engine = next
    engineRunning = true
    categoryRetries = 0
    lock.unlock()
    #if DEBUG
    print("BeatMeter listening \(format.sampleRate) Hz")
    #endif
    return true
  }

  private var loggedLevel = false

  private func consume(_ buffer: AVAudioPCMBuffer) {
    guard let channel = buffer.floatChannelData?[0] else { return }
    let count = Int(buffer.frameLength)
    if count <= 0 { return }
    var sum = 0.0
    for index in 0..<count {
      let sample = Double(channel[index])
      sum += sample * sample
    }
    let rms = min(1, (sum / Double(count)).squareRoot() * 8)
    #if DEBUG
    if !loggedLevel && rms > 0.05 {
      loggedLevel = true
      print("BeatMeter level \(String(format: "%.3f", rms))")
    }
    #endif
    lock.lock()
    latest = rms
    lock.unlock()
  }

  private func tearDownEngine() {
    lock.lock()
    let current = engine
    engine = nil
    engineRunning = false
    latest = 0
    lock.unlock()
    current?.inputNode.removeTap(onBus: 0)
    current?.stop()
  }

  private func installObservers() {
    if !observers.isEmpty { return }
    let center = NotificationCenter.default
    observers.append(center.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main, using: { [weak self] note in
      self?.queue.async { self?.restartIfWanted(note) }
    }))
    observers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main, using: { [weak self] note in
      self?.queue.async { self?.restartIfWanted(note) }
    }))
  }

  private func removeObservers() {
    let center = NotificationCenter.default
    for observer in observers {
      center.removeObserver(observer)
    }
    observers.removeAll()
  }

  private func restartIfWanted(_ note: Notification) {
    if sessionEventsMuted() { return }
    if !shouldRestartSession(note) { return }
    if isCategoryChange(note) {
      lock.lock()
      categoryRetries += 1
      lock.unlock()
    }
    lock.lock()
    let keep = wanted
    lock.unlock()
    if !keep { return }
    _ = startEngine()
  }

  /// Our own `setCategory` posts a route change on the main queue. Restarting
  /// while the engine is already running loops forever and freezes touches.
  /// If that change arrives before the input exists, start once so the tap
  /// is installed on the settled route.
  private func shouldRestartSession(_ note: Notification) -> Bool {
    if note.name == AVAudioSession.routeChangeNotification {
      let reason = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt ?? UInt.max
      if reason == AVAudioSession.RouteChangeReason.newDeviceAvailable.rawValue
        || reason == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue {
        return true
      }
      if reason == AVAudioSession.RouteChangeReason.categoryChange.rawValue {
        lock.lock()
        let running = engineRunning
        let retries = categoryRetries
        lock.unlock()
        return !running && retries < 1
      }
      return false
    }
    if note.name == AVAudioSession.interruptionNotification {
      let type = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt ?? UInt.max
      return type == AVAudioSession.InterruptionType.ended.rawValue
    }
    return false
  }

  private func isCategoryChange(_ note: Notification) -> Bool {
    guard note.name == AVAudioSession.routeChangeNotification else { return false }
    let reason = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt ?? UInt.max
    return reason == AVAudioSession.RouteChangeReason.categoryChange.rawValue
  }

  private func muteSessionEvents() {
    lock.lock()
    sessionMute += 1
    lock.unlock()
  }

  private func unmuteSessionEvents() {
    lock.lock()
    sessionMute = max(0, sessionMute - 1)
    lock.unlock()
  }

  private func sessionEventsMuted() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    return sessionMute > 0
  }

  private func rememberSession(_ session: AVAudioSession) {
    if savedCategory != nil { return }
    savedCategory = session.category
    savedMode = session.mode
    savedOptions = session.categoryOptions
  }

  /// Hand the session back to cues. notifyOthersOnDeactivation lets the ducked
  /// player resume, and the next cue applies the playback category again.
  private func restoreSession() {
    let session = AVAudioSession.sharedInstance()
    if let savedCategory {
      try? session.setCategory(savedCategory, mode: savedMode ?? .default, options: savedOptions)
    }
    try? session.setActive(false, options: [.notifyOthersOnDeactivation])
    savedCategory = nil
    savedMode = nil
    savedOptions = []
  }

  private func statusJson(listening: Bool, permission: String? = nil, detail: String? = nil) -> String {
    let name = permission ?? permissionName()
    let why = detail ?? (listening ? "listening" : "idle")
    let payload: [String: Any] = [
      "listening": listening,
      "permission": name,
      "detail": why,
    ]
    guard let data = try? JSONSerialization.data(withJSONObject: payload),
          let text = String(data: data, encoding: .utf8) else {
      return "{\"listening\":false,\"permission\":\"unavailable\",\"detail\":\"encode\"}"
    }
    return text
  }
}
