import CryptoKit
import Foundation

/// X25519 plus HKDF-SHA256 plus HMAC-SHA256. The transcript matches
/// src/remote/relay/exchange.ts. CryptoKit does not expose point addition, so
/// this is the primitive both the watch and the TypeScript side can run.
enum WatchExchange {
  static func transcript(
    code: String,
    role: String,
    nonce: String,
    controllerPublic: String,
    tvPublic: String,
    pairingId: String,
    token: String
  ) -> String {
    [ "anthem-pair-v2", code, role, nonce, controllerPublic, tvPublic, pairingId, token ].joined(separator: "\n")
  }

  static func derive(
    privateKey: Curve25519.KeyAgreement.PrivateKey,
    peerPublic: Data,
    code: String,
    transcript: String
  ) -> (macKey: Data, sessionSecret: Data)? {
    guard peerPublic.count == 32,
          let peer = try? Curve25519.KeyAgreement.PublicKey(rawRepresentation: peerPublic),
          let shared = try? privateKey.sharedSecretFromKeyAgreement(with: peer) else {
      return nil
    }
    let rawShared = shared.withUnsafeBytes { Data($0) }
    if rawShared.allSatisfy({ $0 == 0 }) { return nil }
    let info = Data("AnthemGymTimer-pair-v2\n\(transcript)".utf8)
    let key = shared.hkdfDerivedSymmetricKey(
      using: SHA256.self,
      salt: Data(code.utf8),
      sharedInfo: info,
      outputByteCount: 64
    )
    let raw = key.withUnsafeBytes { Data($0) }
    guard raw.count == 64 else { return nil }
    return (Data(raw.prefix(32)), Data(raw.dropFirst(32)))
  }

  static func confirm(macKey: Data, label: String, transcript: String) -> String {
    let code = HMAC<SHA256>.authenticationCode(
      for: Data("\(label)\n\(transcript)".utf8),
      using: SymmetricKey(data: macKey)
    )
    return WatchRelayHex.encode(Data(code))
  }

  /// Four digits. Keep the transcript and the modulo identical to comparisonCode in exchange.ts.
  static func comparisonCode(
    privateKey: Curve25519.KeyAgreement.PrivateKey,
    peerPublic: Data,
    role: String,
    nonce: String,
    controllerPublic: String,
    tvPublic: String,
    pairingId: String
  ) -> String? {
    guard peerPublic.count == 32,
          let peer = try? Curve25519.KeyAgreement.PublicKey(rawRepresentation: peerPublic),
          let shared = try? privateKey.sharedSecretFromKeyAgreement(with: peer) else {
      return nil
    }
    let rawShared = shared.withUnsafeBytes { Data($0) }
    if rawShared.allSatisfy({ $0 == 0 }) { return nil }
    let info = Data(
      ["anthem-pair-sas-v2", role, nonce, controllerPublic, tvPublic, pairingId].joined(separator: "\n").utf8
    )
    let key = shared.hkdfDerivedSymmetricKey(
      using: SHA256.self,
      salt: Data(),
      sharedInfo: info,
      outputByteCount: 4
    )
    let raw = key.withUnsafeBytes { Data($0) }
    guard raw.count == 4 else { return nil }
    let value = (UInt32(raw[0]) << 24) | (UInt32(raw[1]) << 16) | (UInt32(raw[2]) << 8) | UInt32(raw[3])
    return String(format: "%04u", value % 10000)
  }

  /// Keep identical to confirmTvShows in src/remote/relay/exchange.ts.
  static func confirmTvShows(_ code: String) -> String {
    "Confirm the TV shows \(code)"
  }

  static func confirmMatches(macKey: Data, label: String, transcript: String, tag: String) -> Bool {
    guard let presented = WatchRelayHex.decode(tag) else { return false }
    return HMAC<SHA256>.isValidAuthenticationCode(
      presented,
      authenticating: Data("\(label)\n\(transcript)".utf8),
      using: SymmetricKey(data: macKey)
    )
  }
}
