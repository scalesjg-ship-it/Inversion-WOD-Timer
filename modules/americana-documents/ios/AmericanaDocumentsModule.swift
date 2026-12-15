import ExpoModulesCore

/// Small persistent strings for Apple TV. UserDefaults is not the caches
/// directory AsyncStorage uses on tvOS, so a gym name survives the app closing.
/// iPhone builds link the same module and the JS layer does not call it.
@ExpoModule("TvDocuments")
public class TvDocumentsModule: Module {
  private let defaults = UserDefaults.standard
  private let prefix = "americana.documents."

  private func namespaced(_ key: String) -> String {
    prefix + key
  }

  @JS
  func getItem(_ key: String) -> String? {
    defaults.string(forKey: namespaced(key))
  }

  @JS
  func setItem(_ key: String, _ value: String) {
    defaults.set(value, forKey: namespaced(key))
  }

  @JS
  func removeItem(_ key: String) {
    defaults.removeObject(forKey: namespaced(key))
  }
}
