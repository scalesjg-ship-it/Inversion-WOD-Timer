package expo.modules.americanabeatmeter

import android.Manifest
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.app.UiModeManager
import androidx.core.content.ContextCompat
import io.github.expo.modules.v2.ExpoModule
import io.github.expo.modules.v2.JS
import io.github.expo.modules.v2.Module
import io.github.expo.modules.v2.react.androidContext
import kotlin.math.sqrt
import org.json.JSONObject

/**
 * Loudness only. Short buffers are read, reduced to one number, and discarded.
 * Fire TV and Android TV report that they cannot listen. This module does not
 * declare RECORD_AUDIO; the app manifest adds it for phone builds only.
 */
@ExpoModule("BeatMeter")
class BeatMeterModule : Module() {
  private val meter = BeatMeter()

  @JS
  fun describe(): String = meter.describe(androidContext)

  @JS
  @Suppress("UNUSED_PARAMETER")
  fun begin(ask: Boolean): String = meter.begin(androidContext)

  @JS
  fun stop() {
    meter.stop()
  }

  @JS
  fun level(): Double = meter.level
}

private class BeatMeter {
  @Volatile private var latest: Double = 0.0
  @Volatile private var running = false
  private var recorder: AudioRecord? = null
  private var thread: Thread? = null

  val level: Double
    get() = latest

  fun describe(context: android.content.Context?): String {
    val block = blocked(context)
    if (block != null) return json(listening = false, permission = "unavailable", detail = block)
    val granted = permissionGranted(context)
    return json(listening = running, permission = if (granted) "granted" else "unknown", detail = if (running) "listening" else "idle")
  }

  fun begin(context: android.content.Context?): String {
    val block = blocked(context)
    if (block != null) return json(listening = false, permission = "unavailable", detail = block)
    if (!permissionGranted(context)) {
      return json(listening = false, permission = "unknown", detail = "needs-permission")
    }
    if (running && recorder != null) {
      return json(listening = true, permission = "granted", detail = "listening")
    }
    val started = startRecorder()
    return if (started) {
      json(listening = true, permission = "granted", detail = "listening")
    } else {
      json(listening = false, permission = "granted", detail = "no-input")
    }
  }

  fun stop() {
    running = false
    latest = 0.0
    thread?.interrupt()
    thread = null
    releaseRecorder()
  }

  private fun blocked(context: android.content.Context?): String? {
    if (context == null) return "unavailable"
    if (fireTv(context)) return "fire-tv"
    if (television(context)) return "android-tv"
    if (!context.packageManager.hasSystemFeature(PackageManager.FEATURE_MICROPHONE)) return "no-mic"
    return null
  }

  private fun fireTv(context: android.content.Context): Boolean {
    if (context.packageManager.hasSystemFeature("amazon.hardware.fire_tv")) return true
    return Build.MANUFACTURER.equals("Amazon", ignoreCase = true)
  }

  private fun television(context: android.content.Context): Boolean {
    val ui = context.getSystemService(UiModeManager::class.java) ?: return false
    return ui.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
  }

  private fun permissionGranted(context: android.content.Context?): Boolean {
    if (context == null) return false
    return ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
  }

  private fun startRecorder(): Boolean {
    stop()
    val rate = 16_000
    val channel = AudioFormat.CHANNEL_IN_MONO
    val encoding = AudioFormat.ENCODING_PCM_16BIT
    val min = AudioRecord.getMinBufferSize(rate, channel, encoding)
    if (min <= 0) return false
    val size = min * 2
    val next = try {
      AudioRecord(MediaRecorder.AudioSource.MIC, rate, channel, encoding, size)
    } catch (_: SecurityException) {
      return false
    } catch (_: IllegalArgumentException) {
      return false
    }
    if (next.state != AudioRecord.STATE_INITIALIZED) {
      next.release()
      return false
    }
    try {
      next.startRecording()
    } catch (_: IllegalStateException) {
      next.release()
      return false
    }
    if (next.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
      next.release()
      return false
    }
    recorder = next
    running = true
    val worker = Thread {
      val buffer = ShortArray(min)
      while (running && !Thread.currentThread().isInterrupted) {
        val read = next.read(buffer, 0, buffer.size)
        if (read <= 0) continue
        var sum = 0.0
        for (index in 0 until read) {
          val sample = buffer[index] / 32768.0
          sum += sample * sample
        }
        latest = sqrt(sum / read).coerceAtMost(1.0) * 4.0
        if (latest > 1.0) latest = 1.0
      }
    }
    worker.name = "americana-beat-meter"
    thread = worker
    worker.start()
    return true
  }

  private fun releaseRecorder() {
    val current = recorder
    recorder = null
    if (current == null) return
    try {
      current.stop()
    } catch (_: IllegalStateException) {
      // Already stopped.
    }
    current.release()
  }

  private fun json(listening: Boolean, permission: String, detail: String): String {
    return JSONObject()
      .put("listening", listening)
      .put("permission", permission)
      .put("detail", detail)
      .toString()
  }
}
