package expo.modules.americanadocuments

import io.github.expo.modules.v2.ExpoModule
import io.github.expo.modules.v2.JS
import io.github.expo.modules.v2.Module

/**
 * Phones and Fire TV keep AsyncStorage. These methods exist so the module
 * links, and JavaScript does not call them outside Apple TV.
 */
@ExpoModule("TvDocuments")
class TvDocumentsModule : Module() {
  @JS
  fun getItem(key: String): String? = null

  @JS
  @Suppress("UNUSED_PARAMETER")
  fun setItem(key: String, value: String) = Unit

  @JS
  @Suppress("UNUSED_PARAMETER")
  fun removeItem(key: String) = Unit
}
