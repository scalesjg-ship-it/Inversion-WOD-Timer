import ExpoModulesCore

// Keep this record out of AmericanaWatchLinkModule.swift. That file imports
// DeviceDiscoveryUI and UIKit on tvOS, which also bring in Combine.Record.
@Record
struct WatchLinkEvent {
  var json: String = ""
}
