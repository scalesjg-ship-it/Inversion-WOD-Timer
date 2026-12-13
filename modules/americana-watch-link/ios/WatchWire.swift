import Foundation

/// Line-delimited JSON for the remote protocol.
/// Field names match src/remote/protocol.ts.
///
/// `version` is what this watch speaks. `oldestVersion` is the oldest timer
/// line it still runs. Commands stay on version 1 so an older TV, which
/// requires `v == 1`, still starts and pauses the clock. Hello and state
/// use `version` and carry `capabilities`.
///
/// An older TV drops a version-2 hello and never answers. This watch then
/// shows the existing "code was not accepted" line. It cannot tell an older
/// TV from a wrong code, because the older TV stays silent. A version outside
/// 1...2 is reported as `WatchLine.version` so the face can say to update.
enum WatchWire {
  static let version = 2
  static let oldestVersion = 1
  static let serviceName = "Americana-Timer"
  static let maxBytes = 4096
  /// Keep in step with REMOTE_CAPABILITIES in src/remote/protocol.ts.
  static let capabilities = ["state", "watch-commands", "phone-commands", "presets", "sync", "beat"]

  static func updateMessage(device: String) -> String {
    let name: String
    switch device {
    case "phone":
      name = "phone"
    case "watch":
      name = "Apple Watch"
    case "tv", "TV":
      name = "TV"
    default:
      name = "TV"
    }
    return "Update Anthem Gym Timer on your \(name)"
  }

  static func encodeLine(_ object: [String: Any]) -> String? {
    guard JSONSerialization.isValidJSONObject(object),
          let data = try? JSONSerialization.data(withJSONObject: object),
          data.count <= maxBytes,
          let text = String(data: data, encoding: .utf8) else {
      return nil
    }
    return text + "\n"
  }

  static func commandLine(id: String, name: String) -> String? {
    guard ["start", "pause", "resume", "reset"].contains(name), !id.isEmpty, id.count <= 64 else {
      return nil
    }
    // Version 1 on purpose. An older TV drops any other number and would ignore Start.
    return encodeLine(["v": 1, "type": "command", "id": id, "name": name])
  }

  static func read(_ line: String) -> WatchLine {
    let text = line.hasSuffix("\n") ? String(line.dropLast()) : line
    guard !text.isEmpty, let data = text.data(using: .utf8), data.count <= maxBytes,
          let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
      return .malformed
    }
    guard let version = jsonInt(object["v"]) else { return .malformed }
    if version < oldestVersion || version > WatchWire.version { return .version(version) }
    guard object["type"] is String || object["kind"] is String else { return .malformed }
    return .object(object)
  }

  static func decodeObject(_ line: String) -> [String: Any]? {
    guard case .object(let object) = read(line), object["type"] is String else { return nil }
    return object
  }
}

enum WatchLine {
  case object([String: Any])
  case version(Int)
  case malformed
}

private func jsonInt(_ value: Any?) -> Int? {
  if let number = value as? Int { return number }
  if let number = value as? NSNumber {
    if CFGetTypeID(number) == CFBooleanGetTypeID() { return nil }
    return number.intValue
  }
  return nil
}

/// Buffers a TCP-style byte stream into JSON lines.
final class WatchFramer {
  private var buffer = Data()

  func reset() {
    buffer.removeAll(keepingCapacity: false)
  }

  func append(_ data: Data) -> [String] {
    if buffer.count + data.count > WatchWire.maxBytes * 4 {
      buffer.removeAll(keepingCapacity: false)
    }
    buffer.append(data)
    var lines: [String] = []
    while let newline = buffer.firstIndex(of: 0x0A) {
      let line = buffer.subdata(in: buffer.startIndex..<newline)
      buffer.removeSubrange(buffer.startIndex...newline)
      guard line.count <= WatchWire.maxBytes, let text = String(data: line, encoding: .utf8), !text.isEmpty else {
        continue
      }
      lines.append(text)
    }
    return lines
  }
}
