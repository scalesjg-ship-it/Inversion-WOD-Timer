import XCTest

/// Drives the Apple TV simulator with the Siri Remote.
///
/// Tabs open when they gain focus. Select on the focused tab leaves that
/// screen open. For Time keeps Pause, Finish, and Reset mounted. Select and
/// Menu pause a running clock and stay on the timer. The next Menu leaves.
/// Apple Watch pairing is under Settings, Remote. Multi-part workouts, the
/// part editor, round count and undo, and the finish summary are remote-only.
final class AmericanaRemoteUITests: XCTestCase {
  private let app = XCUIApplication()
  private let remote = XCUIRemote.shared
  private var lines: [String] = []
  private var keptFace = ""
  private var keptClock: Int?

  override func setUpWithError() throws {
    continueAfterFailure = true
    app.launchArguments += ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launch()
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "App did not stay in the foreground")
  }

  override func tearDownWithError() throws {
    let body = lines.joined(separator: "\n")
    print("APPLETV_REPORT_BEGIN")
    print(body)
    print("APPLETV_REPORT_END")
    let attachment = XCTAttachment(string: body)
    attachment.name = "step-report.txt"
    attachment.lifetime = .keepAlways
    add(attachment)
  }

  func testRemoteTabsAndTimerControls() {
    step("tab WOD") { openWodTab() }
    step("tab Settings") { openTab("tab-settings", screen: "screen-settings", direction: .right) }
    step("tab Help") { openTab("tab-help", screen: "screen-help", direction: .right) }
    step("Help sections") { walkHelp() }
    step("remote left returns to Settings") { openTab("tab-settings", screen: "screen-settings", direction: .left) }
    step("remote left returns to WOD") { openTab("tab-wod", screen: "screen-wod", direction: .left) }
    step("remote down leaves the tab bar") { downIntoContent() }
    step("remote up returns to the tab bar") { upToTabBar() }
    step("remote select keeps the focused tab open") { selectFocusedTab() }

    step("focus starts on Pause") {
      startForTime()
      return assertPauseFocused()
    }
    step("clock reaches For Time work") { waitForWorkPhase() }
    step("Select pauses and focus stays on Resume") { selectPausesOntoResume() }
    step("paused For Time has no pairing prompt") { pausedTimerHasNoPairing() }
    step("Resume continues") { resumeContinues() }
    step("Play/Pause toggles") { playPauseToggles() }
    step("Finish (For Time)") { stopForTime() }
    step("Reset opens Are you sure") { openResetConfirm() }
    step("No keeps the finished timer") { declineResetKeepsTimer() }
    step("Yes resets") { confirmResetYes() }
    step("Menu pauses rather than leaving") {
      startAgainIfNeeded()
      return menuPausesAndStays()
    }
    step("second Menu leaves the timer") { secondMenuLeaves() }
  }

  /// Relaunches with `-AmericanaWatchStatus unsupported`. Apple TV HD cannot
  /// open DeviceDiscoveryUI. The timer stays clear. Settings, Watch, shows the code.
  func testWatchHdCodePairing() {
    app.terminate()
    app.launchArguments += ["-AmericanaWatchStatus", "unsupported"]
    app.launch()
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "App did not stay in the foreground")
    step("HD pairing code is under Settings Remote") { hdPairingCode() }
    step("HD opens For Time") { startForTime() }
    step("HD timer has no pairing prompt") { hdTimerHasNoPairing() }
  }

  func testIntervalPresets() {
    step("Intervals presets") { showIntervalPresets() }
  }

  /// Simulator builds set EXPO_PUBLIC_UPDATE_CHECK_TEST so a launch URL can
  /// pretend the install is older or current. The TV prompt is modal: focus
  /// starts on Later, Right reaches Update, and Menu dismisses without leaving.
  func testUpdateBannerMockVersions() {
    step("current launch hides the update prompt") {
      XCTAssertTrue(any("screen-wod").waitForExistence(timeout: 20), "WOD did not open. \(snapshot())")
      // A live fetch used to finish after this wait. Hold long enough that a
      // production manifest would have covered the home screen.
      Thread.sleep(forTimeInterval: 4)
      XCTAssertFalse(any("update-banner").exists, "Prompt showed on a current install. \(snapshot())")
      return "hidden"
    }
    step("outdated mock shows the update prompt") {
      openUpdateCheckLink("americana:///?updateInstalled=1.0.0&updateLatest=1.0.99")
      XCTAssertTrue(any("update-banner").waitForExistence(timeout: 12), "Outdated mock did not show the prompt. \(snapshot())")
      XCTAssertTrue(any("update-later").exists, "Later missing. \(snapshot())")
      XCTAssertTrue(any("update-open").exists, "Update missing. \(snapshot())")
      return "visible"
    }
    step("focus starts on Later") {
      XCTAssertTrue(waitFocus("update-later", timeout: 6), "Focus did not start on Later. \(snapshot())")
      return focusedIdentifier()
    }
    step("Right reaches Update") {
      press(.right, settle: 0.6)
      XCTAssertTrue(waitFocus("update-open", timeout: 4), "Right did not reach Update. \(snapshot())")
      return focusedIdentifier()
    }
    step("Menu dismisses the prompt") {
      press(.menu, settle: 0.8)
      XCTAssertTrue(app.wait(for: .runningForeground, timeout: 6), "Menu left the app. \(snapshot())")
      XCTAssertTrue(waitGone("update-banner", timeout: 6), "Menu did not dismiss the prompt. \(snapshot())")
      XCTAssertTrue(any("screen-wod").exists, "Menu left the home screen. \(snapshot())")
      return "dismissed"
    }
    step("prompt stays off the running clock") {
      openUpdateCheckLink("americana:///?updateInstalled=1.0.0&updateLatest=1.1.0")
      XCTAssertTrue(any("update-banner").waitForExistence(timeout: 12), "Prompt did not return for a newer mock. \(snapshot())")
      press(.menu, settle: 0.8)
      XCTAssertTrue(waitGone("update-banner", timeout: 6), "Menu did not dismiss the newer prompt. \(snapshot())")
      _ = startForTime()
      XCTAssertTrue(any("timer-face").waitForExistence(timeout: 12), "Timer did not open. \(snapshot())")
      XCTAssertFalse(any("update-banner").exists, "Prompt stayed on the timer. \(snapshot())")
      return "hidden on timer"
    }
    step("current mock hides the prompt") {
      press(.menu, settle: 0.8)
      press(.menu, settle: 0.8)
      openUpdateCheckLink("americana:///?updateInstalled=1.0.99&updateLatest=1.0.99")
      XCTAssertTrue(any("screen-wod").waitForExistence(timeout: 12) || any("screen-setup").waitForExistence(timeout: 2), "Did not leave the timer. \(snapshot())")
      if any("screen-setup").exists {
        press(.menu, settle: 0.8)
      }
      XCTAssertTrue(waitGone("update-banner", timeout: 8), "Current mock left the prompt up. \(snapshot())")
      return "hidden"
    }
  }

  /// Settings is a sidebar under the tab bar. Down from Settings lands on the
  /// first category, each category changes the pane, Right enters an option,
  /// and Left returns to that category. Up from the top of the sidebar reaches
  /// Settings again. Menu from an option returns to the sidebar, and Menu from
  /// the sidebar returns to the previous tab without leaving the app.
  func testSettingsMasterDetail() {
    step("open Settings") { openTab("tab-settings", screen: "screen-settings", direction: .right) }
    step("Down into the sidebar") { downToCategory("settings-category-brand", detail: "settings-detail-brand") }
    step("Down to Look") { downToCategory("settings-category-look", detail: "settings-detail-look") }
    step("Down to Display") { downToCategory("settings-category-display", detail: "settings-detail-display") }
    step("Down to Colors") { downToCategory("settings-category-colors", detail: "settings-detail-colors") }
    step("Down to Logo") { downToCategory("settings-category-logo", detail: "settings-detail-logo") }
    step("Right into options") { rightIntoLogoOptions() }
    step("Left back to the sidebar") { leftToSidebar("settings-category-logo") }
    step("Up to the Settings tab") { upSidebarToTab() }
    step("Menu from an option returns to the sidebar") { menuFromOptionToSidebar() }
    step("Menu from the sidebar leaves Settings") { menuFromSidebarLeavesSettings() }
  }

  /// Sound sits above Remote. Right enters the voice countdown switch.
  /// Select turns it on, Select again turns it off, and Left returns to Sound.
  func testSoundVoiceCountdown() {
    step("open Settings") { openTab("tab-settings", screen: "screen-settings", direction: .right) }
    step("Down to Sound") { downToSound() }
    step("Right into Voice countdown") { rightIntoVoiceCountdown() }
    step("Select turns voice countdown on") { setVoiceCountdown(true) }
    step("Select turns voice countdown off") { setVoiceCountdown(false) }
    step("Left returns to Sound") { leftToSound() }
  }

  /// Down from the lead-in minutes minus must leave that button. Save preset
  /// sits above Start, so a second Down reaches Start. Up returns to the row.
  func testDownFromLeadInMinusReachesStart() {
    step("open Tabata setup") { openTabataSetup() }
    step("focus lead-in minus") {
      XCTAssertTrue(
        nudge("lead-in-minutes-dec", directions: [.down, .left], limit: 16),
        "Could not focus lead-in minutes minus. \(snapshot())"
      )
      return focusedIdentifier()
    }
    step("Down from lead-in minus reaches Start") {
      press(.down, settle: 0.7)
      if !focused("start-timer") {
        press(.down, settle: 0.7)
      }
      if !focused("start-timer") {
        press(.down, settle: 0.7)
      }
      XCTAssertTrue(focused("start-timer"), "Down from lead-in minus did not reach Start. \(snapshot())")
      XCTAssertEqual(app.state, .runningForeground, "Down left the app")
      return focusedIdentifier()
    }
    step("Up from Start returns to the lead-in row") {
      press(.up, settle: 0.7)
      let onLeadIn = leadInFocused()
      if !onLeadIn {
        press(.up, settle: 0.7)
      }
      XCTAssertTrue(leadInFocused(), "Up from Start did not return to lead-in. \(snapshot())")
      XCTAssertEqual(app.state, .runningForeground, "Up left the app")
      return focusedIdentifier()
    }
  }

  /// Multi-part is the sixth WOD card. The builder's first Edit takes focus.
  /// Disabled Move up is skipped. Down reaches Start and Up leaves it. Each
  /// part editor opens from Edit, Down from its last control reaches Save part,
  /// Up returns, and Menu comes back. A For Time part that is not last shows
  /// the required cap. Menu from the builder returns to WOD.
  func testMultiPartBuilderAndPartEditor() {
    step("open Multi-part builder") { openMultiBuilder() }
    step("builder focus lands on Edit") { builderFocusLandsOnEdit() }
    step("Right skips disabled Move up") { rightSkipsDisabledMoveUp() }
    step("Down through the builder reaches Start") { downBuilderToStart() }
    step("Up from Start leaves Start") { upFromBuilderStart() }
    step("AMRAP part editor opens") { openPartEditor(part: 0, titleParts: ["Part 1", "AMRAP"]) }
    step("AMRAP editor focus lands") { assertEditorFocus(["amrap-8", "amrap-10", "amrap-12", "amrap-15", "amrap-20", "amrap-minutes-dec", "amrap-minutes-inc"]) }
    step("Down from AMRAP time reaches Save part") { downToSave(from: ["amrap-minutes-dec", "amrap-minutes-inc", "amrap-seconds-dec", "amrap-seconds-inc"]) }
    step("Up from Save part returns to AMRAP time") { upFromSave(to: ["amrap-minutes-dec", "amrap-minutes-inc", "amrap-seconds-dec", "amrap-seconds-inc"]) }
    step("Menu returns from the AMRAP editor") { menuBackToBuilder() }
    step("EMOM part editor opens") { openPartEditor(part: 1, titleParts: ["Part 2", "EMOM"]) }
    step("EMOM editor focus lands") { assertEditorFocus(["emom-every-minutes-dec", "emom-every-minutes-inc", "emom-rounds-8", "rounds-dec", "rounds-inc"]) }
    step("Down from EMOM rounds reaches Save part") { downToSave(from: ["rounds-dec", "rounds-inc"]) }
    step("Up from Save part returns to EMOM rounds") { upFromSave(to: ["rounds-dec", "rounds-inc"]) }
    step("Menu returns from the EMOM editor") { menuBackToBuilder() }
    step("Intervals part editor opens") { openPartEditor(part: 2, titleParts: ["Part 3", "Intervals"]) }
    step("Intervals editor focus lands") { assertEditorFocus(["work-minutes-dec", "work-minutes-inc", "interval-preset-tabata", "interval-warning-0"]) }
    step("Down from the warning chips reaches Save part") { downToSave(from: ["interval-warning-0", "interval-warning-10", "interval-warning-30"]) }
    step("Up from Save part returns to the warning chips") { upFromSave(to: ["interval-warning-0", "interval-warning-10", "interval-warning-30"]) }
    step("Menu returns from the Intervals editor") { menuBackToBuilder() }
    step("For Time part needs a cap") { addForTimeBeforeAnotherPart() }
    step("For Time editor focus lands on the cap") { openCappedForTimeEditor() }
    step("Down from the cap reaches Save part") { downToSave(from: ["cap-minutes-dec", "cap-minutes-inc", "cap-seconds-dec", "cap-seconds-inc"]) }
    step("Up from Save part returns to the cap") { upFromSave(to: ["cap-minutes-dec", "cap-minutes-inc", "cap-seconds-dec", "cap-seconds-inc"]) }
    step("Menu returns from the For Time editor") { menuBackToBuilder() }
    step("Menu leaves the builder") { menuLeavesBuilder() }
  }

  /// Up counts a round and Down undoes it. The lead-in does not count. The
  /// finish summary is not focusable: focus stays on Go again or Reset, Left
  /// and Right move between them, and Menu leaves the timer and then setup.
  func testRoundCountUndoAndFinishSummary() {
    step("start For Time") { startForTime() }
    step("focus starts on Pause") { assertPauseFocused() }
    step("Up during lead-in does not count") { leadInIgnoresUp() }
    step("clock reaches For Time work") { waitForWorkPhase() }
    step("Up counts a round") { countOneRound(expected: "R1") }
    step("Up counts a second round") { countOneRound(expected: "R2") }
    step("Down undoes the last round") { undoLastRound(gone: "R2", kept: "R1") }
    step("Finish shows the round summary") { finishShowsSummary() }
    step("finish summary leaves focus on a button") { summaryFocusStaysOnButtons() }
    step("Left and Right move across the finished clock") { moveAcrossFinishedButtons() }
    step("Menu leaves the finish summary") { menuLeavesFinishedTimer() }
    step("Menu leaves setup") { menuLeavesSetup() }
  }

  func testForTimeDownReachesStart() {
    step("open For Time") { openSetupMode("mode-forTime", screen: "screen-setup") }
    step("Down reaches Start") { downUntilStart("start-timer") }
  }

  func testAmrapDownReachesStart() {
    step("open AMRAP") { openSetupMode("mode-amrap", screen: "screen-setup") }
    step("Down reaches Start") { downUntilStart("start-timer") }
  }

  func testEmomDownReachesStart() {
    step("open EMOM") { openSetupMode("mode-emom", screen: "screen-setup") }
    step("Down reaches Start") { downUntilStart("start-timer") }
  }

  func testIntervalsDownReachesStart() {
    step("open Intervals") { openSetupMode("mode-intervals", screen: "screen-setup") }
    step("Down reaches Start") { downUntilStart("start-timer") }
  }

  func testCountdownDownReachesStart() {
    step("open Countdown") { openSetupMode("mode-countdown", screen: "screen-countdown") }
    step("Down reaches Start") { downUntilStart("start-countdown") }
  }

  /// Right from Display must land on Beat ring and stay there. A Left correction
  /// that runs for every row, or a scaled full-width row, snaps it back.
  func testDisplayRightStaysOnBeatRing() {
    step("open Settings") { openTab("tab-settings", screen: "screen-settings", direction: .right) }
    step("Down to Brand") { downToCategory("settings-category-brand", detail: "settings-detail-brand") }
    step("Down to Look") { downToCategory("settings-category-look", detail: "settings-detail-look") }
    step("Down to Display") { downToCategory("settings-category-display", detail: "settings-detail-display") }
    step("Right stays on Beat ring") {
      XCTAssertTrue(focused("settings-category-display"), "Right was not taken from Display. \(snapshot())")
      press(.right, settle: 0.7)
      XCTAssertTrue(focused("beat-ring"), "Right from Display did not land on Beat ring. \(snapshot())")
      Thread.sleep(forTimeInterval: 2)
      XCTAssertTrue(focused("beat-ring"), "Beat ring did not keep focus. \(snapshot())")
      XCTAssertFalse(focused("settings-category-display"), "Focus snapped back to Display. \(snapshot())")
      XCTAssertEqual(app.state, .runningForeground, "Right left the app")
      return focusedIdentifier()
    }
  }

  // MARK: - Steps

  private func openWodTab() -> String {
    XCTAssertTrue(
      any("mode-forTime").waitForExistence(timeout: 90) || any("screen-wod").waitForExistence(timeout: 5),
      "WOD did not appear. \(snapshot())"
    )
    guard any("screen-wod").exists || any("mode-forTime").exists else {
      return "WOD screen missing. \(snapshot())"
    }
    let tab = ensureTabFocused()
    XCTAssertTrue(tab == "tab-wod", "Up from the home card should land on WOD. \(snapshot())")
    XCTAssertTrue(any("screen-wod").exists, "WOD copy left the screen. \(snapshot())")
    press(.select, settle: 0.6)
    XCTAssertTrue(any("screen-wod").exists, "Select on WOD left the tab. \(snapshot())")
    return "focus=\(focusedIdentifier()) screen=\(any("screen-wod").exists)"
  }

  private func openTab(_ id: String, screen: String, direction: XCUIRemote.Button) -> String {
    _ = ensureTabFocused()
    if !(any(screen).exists && (focused(id) || tabSelected(id))) {
      for _ in 0..<3 {
        press(direction, settle: 0.85)
        if any(screen).exists { break }
      }
    }
    let opened = any(screen).waitForExistence(timeout: 8)
    XCTAssertTrue(opened, "\(screen) did not open. \(snapshot())")
    if !focused(id) {
      _ = ensureTabFocused()
    }
    if let current = focusedTab(), current != id {
      for _ in 0..<3 where focusedTab() != id {
        press(direction, settle: 0.7)
      }
    }
    if focused(id) {
      press(.select, settle: 0.6)
    }
    XCTAssertTrue(any(screen).exists, "Select closed \(screen). \(snapshot())")
    XCTAssertTrue(focused(id) || tabSelected(id), "\(id) is not the open tab. \(snapshot())")
    return "opened=\(opened) focus=\(focused(id)) selected=\(tabSelected(id)) \(snapshot())"
  }

  private func downIntoContent() -> String {
    _ = ensureTabFocused()
    press(.down, settle: 0.7)
    let onTab = focusedTab() != nil
    XCTAssertFalse(onTab, "Down stayed on the tab bar. \(snapshot())")
    XCTAssertTrue(
      any("screen-wod").exists || any("mode-forTime").exists,
      "Down left the WOD screen. \(snapshot())"
    )
    return "focus=\(focusedIdentifier())"
  }

  private func upToTabBar() -> String {
    let tab = ensureTabFocused()
    XCTAssertNotNil(tab, "Up did not reach the tab bar. \(snapshot())")
    XCTAssertTrue(any("screen-wod").exists, "Up left WOD. \(snapshot())")
    return "tab=\(tab ?? "none")"
  }

  private func selectFocusedTab() -> String {
    let tab = ensureTabFocused()
    XCTAssertNotNil(tab, "No tab focused before Select. \(snapshot())")
    let screenBefore = any("screen-wod").exists
    press(.select, settle: 0.6)
    XCTAssertTrue(any("screen-wod").exists == screenBefore && any("screen-wod").exists, "Select changed tabs. \(snapshot())")
    XCTAssertEqual(focusedTab(), tab, "Select moved focus off \(tab ?? "?"). \(snapshot())")
    return "tab=\(tab ?? "none") stillWod=\(any("screen-wod").exists)"
  }

  private func assertPauseFocused() -> String {
    XCTAssertTrue(any("timer-pause").waitForExistence(timeout: 15), "Pause never appeared. \(snapshot())")
    let focusedPause = waitFocus("timer-pause", timeout: 6)
    let label = any("timer-pause").label
    XCTAssertTrue(focusedPause, "Focus did not start on Pause. \(snapshot())")
    XCTAssertTrue(label.contains("Pause"), "Focused control label was \(label). \(snapshot())")
    XCTAssertTrue(any("timer-face").exists, "Timer screen was not showing. \(snapshot())")
    return "label=\(label) focus=\(focusedPause) face=\(any("timer-face").label)"
  }

  private func waitForWorkPhase() -> String {
    let ready = waitFace(prefix: "For time", timeout: 25)
    XCTAssertTrue(ready, "For Time did not reach work. face=\(faceLabel()) \(snapshot())")
    XCTAssertTrue(any("timer-finish").waitForExistence(timeout: 5), "Finish was not on the For Time clock. \(snapshot())")
    return "face=\(faceLabel())"
  }

  /// Layout frames for the open category stay inside the detail pane.
  /// A focused row may scale, but its box still has to start and end in that pane.
  private func assertRowsInside(_ detail: String) {
    let rows: [String]
    switch detail {
    case "settings-detail-brand":
      rows = ["brand-name"]
    case "settings-detail-look":
      rows = ["template-inversion-classic", "template-dark-room", "placement-watermark", "placement-fullBleed", "placement-corner"]
    case "settings-detail-display":
      rows = ["background-solid", "background-vignette", "background-edge", "clock-bold", "clock-regular"]
    case "settings-detail-colors":
      rows = ["palette-classic", "palette-patriot", "color-work-toggle", "color-rest-toggle", "color-ui-toggle"]
    case "settings-detail-logo":
      rows = ["logo-entry", "logo-url", "logo-url-load", "logo-blur", "reset-brand"]
    case "settings-detail-sound":
      rows = ["voice-countdown"]
    case "settings-detail-remote":
      rows = ["phone-pair", "watch-status", "watch-pair", "watch-pair-code", "watch-unpair"]
    default:
      rows = []
    }
    let pane = any(detail)
    XCTAssertTrue(pane.waitForExistence(timeout: 4), "\(detail) missing. \(snapshot())")
    let paneFrame = pane.frame
    XCTAssertGreaterThan(paneFrame.width, 1, "\(detail) has no width")
    var checked = 0
    for id in rows {
      let row = any(id)
      guard row.exists, row.frame.width > 1, row.frame.height > 1 else { continue }
      checked += 1
      XCTAssertGreaterThanOrEqual(
        row.frame.minX,
        paneFrame.minX - 1,
        "\(id) starts left of \(detail). row=\(row.frame) pane=\(paneFrame)"
      )
      XCTAssertLessThanOrEqual(
        row.frame.maxX,
        paneFrame.maxX + 1,
        "\(id) ends right of \(detail). row=\(row.frame) pane=\(paneFrame)"
      )
    }
    XCTAssertGreaterThan(checked, 0, "No \(detail) rows were on screen. \(snapshot())")
  }

  private func downToCategory(_ category: String, detail: String) -> String {
    press(.down, settle: 0.7)
    if !focused(category) {
      XCTAssertTrue(
        nudge(category, directions: [.down, .up], limit: 8),
        "Down did not focus \(category). \(snapshot())"
      )
    }
    XCTAssertTrue(any(detail).waitForExistence(timeout: 4), "\(detail) did not appear. \(snapshot())")
    assertRowsInside(detail)
    for other in ["settings-detail-brand", "settings-detail-look", "settings-detail-display", "settings-detail-colors", "settings-detail-logo", "settings-detail-sound", "settings-detail-remote"] where other != detail {
      XCTAssertFalse(any(other).exists, "\(other) was still showing with \(detail). \(snapshot())")
    }
    XCTAssertEqual(app.state, .runningForeground, "Down left the app")
    return "focus=\(focusedIdentifier()) detail=\(detail)"
  }

  private func downToSound() -> String {
    _ = ensureTabFocused()
    press(.down, settle: 0.7)
    XCTAssertTrue(
      nudge("settings-category-sound", directions: [.down], limit: 8),
      "Down did not reach Sound. \(snapshot())"
    )
    XCTAssertTrue(any("settings-detail-sound").waitForExistence(timeout: 4), "Sound pane did not appear. \(snapshot())")
    XCTAssertTrue(any("voice-countdown").waitForExistence(timeout: 4), "Voice countdown was not in Sound. \(snapshot())")
    assertRowsInside("settings-detail-sound")
    for other in ["settings-detail-brand", "settings-detail-look", "settings-detail-display", "settings-detail-colors", "settings-detail-logo", "settings-detail-remote"] {
      XCTAssertFalse(any(other).exists, "\(other) was still showing on Sound. \(snapshot())")
    }
    XCTAssertEqual(app.state, .runningForeground, "Down left the app")
    return "focus=\(focusedIdentifier())"
  }

  private func rightIntoVoiceCountdown() -> String {
    XCTAssertTrue(focused("settings-category-sound"), "Right was not taken from Sound. \(snapshot())")
    press(.right, settle: 0.75)
    XCTAssertTrue(
      focused("voice-countdown") || waitFocus("voice-countdown", timeout: 2),
      "Right from Sound did not focus Voice countdown. \(snapshot())"
    )
    XCTAssertTrue(any("settings-detail-sound").exists, "Right left the Sound pane. \(snapshot())")
    assertRowsInside("settings-detail-sound")
    let label = any("voice-countdown").label
    XCTAssertTrue(label.contains("Voice countdown"), "Voice countdown label was \(label). \(snapshot())")
    XCTAssertFalse(voiceCountdownOn(), "Voice countdown did not start off. \(voiceCountdownDetail())")
    XCTAssertEqual(app.state, .runningForeground, "Right left the app")
    return voiceCountdownDetail()
  }

  private func setVoiceCountdown(_ on: Bool) -> String {
    if !focused("voice-countdown") {
      XCTAssertTrue(
        nudge("voice-countdown", directions: [.right, .left], limit: 4),
        "Could not focus Voice countdown. \(snapshot())"
      )
    }
    if voiceCountdownOn() != on {
      press(.select, settle: 0.8)
    }
    let matched = waitVoiceCountdown(on, timeout: 4)
    XCTAssertEqual(voiceCountdownOn(), on, "Voice countdown did not become \(on ? "On" : "Off"). \(voiceCountdownDetail())")
    XCTAssertTrue(matched, "Voice countdown did not update. \(voiceCountdownDetail())")
    XCTAssertTrue(focused("voice-countdown"), "Select left Voice countdown. \(snapshot())")
    return voiceCountdownDetail()
  }

  private func leftToSound() -> String {
    for _ in 0..<4 where !focused("settings-category-sound") {
      press(.left, settle: 0.65)
    }
    XCTAssertTrue(focused("settings-category-sound"), "Left did not return to Sound. \(snapshot())")
    XCTAssertTrue(any("settings-detail-sound").exists, "Left closed the Sound pane. \(snapshot())")
    XCTAssertTrue(any("voice-countdown").exists, "Left removed Voice countdown. \(snapshot())")
    XCTAssertFalse(voiceCountdownOn(), "Voice countdown was left on. \(voiceCountdownDetail())")
    XCTAssertEqual(app.state, .runningForeground, "Left left the app")
    return focusedIdentifier()
  }

  private func voiceCountdownOn() -> Bool {
    let toggle = any("voice-countdown")
    if let value = toggle.value as? String {
      if value == "1" || value.caseInsensitiveCompare("On") == .orderedSame { return true }
      if value == "0" || value.caseInsensitiveCompare("Off") == .orderedSame { return false }
    }
    if let number = toggle.value as? NSNumber {
      return number.intValue != 0
    }
    let label = toggle.label
    if label.contains("Off") { return false }
    return label.contains("On")
  }

  private func voiceCountdownDetail() -> String {
    let toggle = any("voice-countdown")
    return "label=\(toggle.label) value=\(String(describing: toggle.value))"
  }

  private func waitVoiceCountdown(_ on: Bool, timeout: TimeInterval) -> Bool {
    let deadline = Date().addingTimeInterval(timeout)
    while Date() < deadline {
      if voiceCountdownOn() == on { return true }
      Thread.sleep(forTimeInterval: 0.2)
    }
    return voiceCountdownOn() == on
  }

  private func rightIntoLogoOptions() -> String {
    press(.right, settle: 0.75)
    let option = focused("logo-entry") || focused("logo-url") || focused("logo-url-load") || focused("logo-blur") || focused("reset-brand")
    XCTAssertTrue(option, "Right did not enter the logo options. \(snapshot())")
    XCTAssertFalse(focused("settings-category-logo"), "Right stayed on the sidebar. \(snapshot())")
    XCTAssertTrue(any("settings-detail-logo").exists, "Right left the logo pane. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Right left the app")
    return focusedIdentifier()
  }

  private func leftToSidebar(_ category: String) -> String {
    for _ in 0..<4 where !focused(category) {
      press(.left, settle: 0.65)
    }
    XCTAssertTrue(focused(category), "Left did not return to \(category). \(snapshot())")
    XCTAssertTrue(any("settings-detail-logo").exists, "Left closed the logo pane. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Left left the app")
    return focusedIdentifier()
  }

  private func upSidebarToTab() -> String {
    for _ in 0..<8 where !focused("tab-settings") {
      press(.up, settle: 0.5)
    }
    XCTAssertTrue(focused("tab-settings"), "Up did not reach Settings. \(snapshot())")
    XCTAssertTrue(any("screen-settings").exists, "Up left Settings. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Up left the app")
    return focusedIdentifier()
  }

  private func menuFromOptionToSidebar() -> String {
    press(.down, settle: 0.6)
    if !focused("settings-category-brand") {
      _ = nudge("settings-category-brand", directions: [.up, .down], limit: 6)
    }
    press(.down, settle: 0.6)
    XCTAssertTrue(focused("settings-category-look"), "Could not focus Look before Menu. \(snapshot())")
    press(.right, settle: 0.7)
    XCTAssertFalse(focused("settings-category-look"), "Right did not enter Look options. \(snapshot())")
    press(.menu, settle: 0.9)
    XCTAssertTrue(focused("settings-category-look"), "Menu did not return to Look. \(snapshot())")
    XCTAssertTrue(any("screen-settings").exists, "Menu left Settings. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Menu left the app")
    return focusedIdentifier()
  }

  private func menuFromSidebarLeavesSettings() -> String {
    if !focused("settings-category-brand") {
      _ = nudge("settings-category-brand", directions: [.down, .up], limit: 6)
    }
    press(.menu, settle: 1.0)
    let stayed = app.state == .runningForeground
    let leftSettings = waitGone("screen-settings", timeout: 6)
    let onWod = any("screen-wod").waitForExistence(timeout: 6) || any("mode-forTime").exists
    XCTAssertTrue(stayed, "Menu backgrounded the app. state=\(app.state.rawValue)")
    XCTAssertTrue(leftSettings, "Menu stayed on Settings. \(snapshot())")
    XCTAssertTrue(onWod, "Menu did not return to WOD. \(snapshot())")
    return "focus=\(focusedIdentifier()) wod=\(onWod)"
  }

  private func walkHelp() -> String {
    press(.down, settle: 0.7)
    if !focused("help-watch") {
      XCTAssertTrue(nudge("help-watch", directions: [.down, .up], limit: 6), "Down did not reach Apple Watch. \(snapshot())")
    }
    let watchHelp = any("help-watch").label
    XCTAssertTrue(watchHelp.contains("6-digit code"), "Apple Watch help was \(watchHelp). \(snapshot())")
    XCTAssertTrue(watchHelp.contains("Apple TV HD"), "Apple Watch help omitted Apple TV HD. \(watchHelp)")
    XCTAssertFalse(watchHelp.contains("not an Apple TV HD"), "Apple Watch help still excludes HD. \(watchHelp)")
    XCTAssertFalse(watchHelp.localizedCaseInsensitiveContains("cannot pair"), "Apple Watch help still says HD cannot pair. \(watchHelp)")
    XCTAssertTrue(nudge("help-remote", directions: [.down], limit: 3), "Could not focus Remote. \(snapshot())")
    let remoteHelp = any("help-remote").label
    XCTAssertTrue(remoteHelp.contains("Finish"), "Remote help did not mention Finish. \(remoteHelp)")
    XCTAssertTrue(remoteHelp.contains("Are you sure?"), "Remote help did not mention the reset question. \(remoteHelp)")
    XCTAssertTrue(nudge("help-version", directions: [.down], limit: 14), "Could not focus the version line. \(snapshot())")
    let version = any("help-version").label
    XCTAssertTrue(version.contains("Version"), "Version line was \(version). \(snapshot())")
    for _ in 0..<24 {
      if focused("tab-help") { break }
      if focused("help-watch") {
        press(.up, settle: 0.8)
        if focused("tab-help") { break }
      }
      press(.up, settle: 0.4)
    }
    XCTAssertTrue(focused("tab-help"), "Up did not return to Help. \(snapshot())")
    return "version=\(version) focus=\(focusedIdentifier())"
  }

  private func pausedTimerHasNoPairing() -> String {
    let screen = app.frame
    for id in ["timer-pause", "timer-finish", "timer-reset"] {
      let button = any(id)
      XCTAssertTrue(button.exists, "\(id) missing on the paused clock. \(snapshot())")
      XCTAssertGreaterThanOrEqual(button.frame.minX, -1, "\(id) is off the left edge \(button.frame)")
      XCTAssertLessThanOrEqual(button.frame.maxX, screen.maxX + 1, "\(id) is off the right edge \(button.frame)")
    }
    for id in ["timer-watch", "timer-watch-status", "watch-pair-code", "watch-pair"] {
      XCTAssertFalse(any(id).exists, "\(id) is still on the timer. \(snapshot())")
    }
    // Since clock zoom (#102) the TV action bar also carries compact − / + zoom
    // buttons after Reset while the clock runs or is paused. The whole bar is
    // centered, so measure every control on it, not only the three transport buttons.
    var union = CGRect.null
    for id in ["timer-pause", "timer-finish", "timer-reset", "timer-zoom-out", "timer-zoom-in"] {
      let control = any(id)
      if id.hasPrefix("timer-zoom") && !control.exists { continue }
      union = union.union(control.frame)
    }
    XCTAssertLessThan(abs(union.midX - screen.midX), 80, "Transport row is not centered. union=\(union) screen=\(screen)")
    return "union=\(union)"
  }

  private func hdTimerHasNoPairing() -> String {
    XCTAssertTrue(any("timer-face").waitForExistence(timeout: 8), "Timer face was not showing. \(snapshot())")
    for id in ["timer-watch", "timer-watch-status", "watch-pair-code", "watch-pair", "watch-status"] {
      XCTAssertFalse(any(id).exists, "\(id) is on the timer. \(snapshot())")
    }
    return "face=\(faceLabel())"
  }

  private func hdPairingCode() -> String {
    _ = openTab("tab-settings", screen: "screen-settings", direction: .right)
    press(.down, settle: 0.7)
    XCTAssertTrue(
      nudge("settings-category-remote", directions: [.down], limit: 10),
      "Down did not reach Remote. \(snapshot())"
    )
    XCTAssertTrue(any("settings-detail-remote").waitForExistence(timeout: 4), "Remote pane did not appear. \(snapshot())")
    let status = any("watch-status")
    XCTAssertTrue(status.waitForExistence(timeout: 8), "Watch status did not appear under Remote. \(snapshot())")
    XCTAssertFalse(status.label.contains("Apple TV 4K"), "HD still asked for a 4K. Status was \(status.label). \(snapshot())")
    XCTAssertFalse(status.label.contains("needs an Apple TV"), "HD still blocked pairing. Status was \(status.label). \(snapshot())")
    XCTAssertTrue(status.label.localizedCaseInsensitiveContains("internet"), "Status was \(status.label). \(snapshot())")
    let code = any("watch-pair-code")
    XCTAssertTrue(code.waitForExistence(timeout: 20), "Pairing code did not appear under Remote. \(snapshot())")
    assertRowsInside("settings-detail-remote")
    // Right is the focus-engine path into the pane. Select is the category
    // button's own action. Either one has to land on a focusable control.
    var enteredBy = ""
    for _ in 0..<3 where !focused("phone-pair") && !focused("watch-pair-code") {
      press(.right, settle: 0.7)
      if focused("phone-pair") || focused("watch-pair-code") { enteredBy = "right" }
    }
    if enteredBy.isEmpty {
      press(.select, settle: 0.8)
      if focused("phone-pair") || focused("watch-pair-code") || waitFocus("phone-pair", timeout: 2) {
        enteredBy = "select"
      }
    }
    XCTAssertEqual(enteredBy, "right", "Right from Remote did not enter the pairing controls. \(snapshot())")
    if !focused("watch-pair-code") {
      XCTAssertTrue(
        nudge("watch-pair-code", directions: [.down], limit: 6),
        "Down did not reach the watch pairing code. \(snapshot())"
      )
    }
    let digits = code.label.filter(\.isNumber)
    XCTAssertEqual(digits.count, 6, "Code label was \(code.label). \(snapshot())")
    XCTAssertTrue(focusLanded(), "The pairing code was not a focused element. \(snapshot())")
    for _ in 0..<4 where !focused("settings-category-remote") {
      press(.left, settle: 0.65)
    }
    XCTAssertTrue(focused("settings-category-remote"), "Left did not return to Remote. \(snapshot())")
    // Returning to Remote remounts the pane. The code has to still be there.
    XCTAssertTrue(any("watch-pair-code").waitForExistence(timeout: 4), "Left removed the pairing code. \(snapshot())")
    XCTAssertTrue(any("settings-detail-remote").waitForExistence(timeout: 4), "Left closed the Remote pane. \(snapshot())")
    XCTAssertFalse(any("timer-face").exists, "The timer was still showing the pairing code. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Remote navigation left the app")
    return "entered=\(enteredBy) \(digits) \(status.label) focus=\(focusedIdentifier())"
  }

  private func selectPausesOntoResume() -> String {
    if !focused("timer-pause") {
      _ = nudge("timer-pause", directions: [.left, .up, .down], limit: 6)
    }
    press(.select, settle: 0.8)
    let paused = waitFace(containing: "Paused", timeout: 6)
    let resumeFocused = waitResumeFocused()
    let label = any("timer-pause").label
    let stillThere = any("timer-face").exists && app.state == .runningForeground
    let held = clockHeld(from: clockSeconds())
    XCTAssertTrue(stillThere, "Select left the timer. state=\(app.state.rawValue) \(snapshot())")
    XCTAssertTrue(paused, "Select did not pause. face=\(faceLabel()) \(snapshot())")
    XCTAssertTrue(label.contains("Resume"), "Pause label did not become Resume (\(label)). \(snapshot())")
    XCTAssertTrue(resumeFocused && label.contains("Resume"), "Focus was not on Resume. \(snapshot())")
    XCTAssertTrue(held, "Clock kept moving after Select. now=\(clockSeconds() ?? -1) face=\(faceLabel())")
    return "label=\(label) face=\(faceLabel()) focus=\(focused("timer-pause"))"
  }

  private func resumeContinues() -> String {
    if !focused("timer-pause") {
      _ = nudge("timer-pause", directions: [.left, .up], limit: 6)
    }
    let before = clockSeconds()
    press(.select, settle: 0.8)
    let running = waitFace(timeout: 6) { $0.hasPrefix("For time") && !$0.contains("Paused") }
    let label = any("timer-pause").label
    let advanced = waitClockChange(from: before, timeout: 4)
    XCTAssertTrue(any("timer-face").exists, "Resume left the timer. \(snapshot())")
    XCTAssertTrue(running, "Resume did not continue. face=\(faceLabel()) \(snapshot())")
    XCTAssertTrue(label.contains("Pause"), "Label stayed \(label). \(snapshot())")
    XCTAssertTrue(advanced, "Clock did not advance after Resume. before=\(before ?? -1) now=\(clockSeconds() ?? -1)")
    return "label=\(label) face=\(faceLabel())"
  }

  private func playPauseToggles() -> String {
    let before = clockSeconds()
    press(.playPause, settle: 0.9)
    let paused = waitFace(containing: "Paused", timeout: 6)
    let pausedLabel = any("timer-pause").label
    XCTAssertTrue(any("timer-face").exists, "Play/Pause left the timer. \(snapshot())")
    XCTAssertTrue(paused, "Play/Pause did not pause. face=\(faceLabel()) \(snapshot())")
    XCTAssertTrue(pausedLabel.contains("Resume"), "Label was \(pausedLabel) after Play/Pause. \(snapshot())")
    let held = clockHeld(from: clockSeconds())
    XCTAssertTrue(held, "Clock moved while Play/Pause had paused it")
    press(.playPause, settle: 0.9)
    let resumed = waitFace(timeout: 6) { $0.hasPrefix("For time") && !$0.contains("Paused") }
    let advanced = waitClockChange(from: before, timeout: 4)
    let resumeLabel = any("timer-pause").label
    XCTAssertTrue(resumed, "Second Play/Pause did not resume. face=\(faceLabel()) \(snapshot())")
    XCTAssertTrue(resumeLabel.contains("Pause"), "Label was \(resumeLabel) after the second Play/Pause. \(snapshot())")
    XCTAssertTrue(advanced, "Clock did not advance after Play/Pause resumed")
    return "after=\(faceLabel()) label=\(resumeLabel)"
  }

  private func stopForTime() -> String {
    if faceLabel().contains("Paused") == false {
      if !focused("timer-pause") { _ = nudge("timer-pause", directions: [.left], limit: 4) }
      press(.select, settle: 0.7)
      XCTAssertTrue(waitFace(containing: "Paused", timeout: 6), "Could not pause before Stop. \(snapshot())")
    }
    XCTAssertTrue(nudge("timer-finish", directions: [.right, .left], limit: 4), "Could not focus Finish. \(snapshot())")
    press(.select, settle: 0.8)
    let stopped = waitFace(prefix: "Time,", timeout: 6)
    let gone = waitGone("timer-finish", timeout: 5)
    let again = any("timer-start").waitForExistence(timeout: 5) && any("timer-start").label.contains("Go again")
    XCTAssertTrue(any("timer-face").exists, "Finish left the timer. \(snapshot())")
    XCTAssertTrue(stopped, "Finish did not finish the clock. face=\(faceLabel()) \(snapshot())")
    XCTAssertTrue(gone, "Finish stayed on screen. \(snapshot())")
    XCTAssertTrue(again, "Go again was not shown. label=\(any("timer-start").label) \(snapshot())")
    return "face=\(faceLabel()) goAgain=\(any("timer-start").label)"
  }

  private func openResetConfirm() -> String {
    XCTAssertTrue(nudge("timer-reset", directions: [.right, .left], limit: 4), "Could not focus Reset. \(snapshot())")
    keptFace = faceLabel()
    keptClock = clockSeconds()
    press(.select, settle: 0.8)
    XCTAssertTrue(any("reset-confirm").waitForExistence(timeout: 5), "One Reset press did not ask to confirm. \(snapshot())")
    XCTAssertTrue(app.staticTexts["Are you sure?"].waitForExistence(timeout: 3), "Confirm title was missing. \(snapshot())")
    XCTAssertTrue(any("confirm-reset-no").exists, "No was missing. \(snapshot())")
    XCTAssertTrue(any("confirm-reset-yes").exists, "Yes was missing. \(snapshot())")
    XCTAssertTrue(keptFace.hasPrefix("Time,"), "Reset was not asked from the finished clock. face=\(keptFace)")
    XCTAssertFalse(faceLabel().hasPrefix("For Time"), "One Reset press reset without a Yes. \(snapshot())")
    let landedOnNo = waitFocus("confirm-reset-no", timeout: 3)
    XCTAssertTrue(landedOnNo, "Reset did not land on No. \(snapshot())")
    return "face=\(faceLabel()) clock=\(keptClock ?? -1) no=\(landedOnNo)"
  }

  private func declineResetKeepsTimer() -> String {
    if !focused("confirm-reset-no") {
      XCTAssertTrue(
        nudge("confirm-reset-no", directions: [.up, .down], limit: 4),
        "Could not focus No. \(snapshot())"
      )
    }
    press(.select, settle: 0.8)
    XCTAssertTrue(waitGone("reset-confirm", timeout: 5), "No did not dismiss the question. \(snapshot())")
    XCTAssertFalse(app.staticTexts["Are you sure?"].exists, "Are you sure stayed after No. \(snapshot())")
    XCTAssertEqual(faceLabel(), keptFace, "No changed the clock face. \(snapshot())")
    XCTAssertEqual(clockSeconds(), keptClock, "No changed the time. kept=\(keptClock ?? -1) \(snapshot())")
    XCTAssertTrue(any("timer-start").label.contains("Go again"), "No left the finished timer. \(snapshot())")
    XCTAssertFalse(any("timer-finish").exists, "Finish returned after No. \(snapshot())")
    let backOnReset = waitFocus("timer-reset", timeout: 3) || nudge("timer-reset", directions: [.right, .left], limit: 4)
    XCTAssertTrue(backOnReset, "Focus did not return to Reset. \(snapshot())")
    return "face=\(faceLabel()) clock=\(clockSeconds() ?? -1)"
  }

  private func confirmResetYes() -> String {
    if !any("reset-confirm").exists {
      XCTAssertTrue(nudge("timer-reset", directions: [.right, .left], limit: 4), "Could not focus Reset. \(snapshot())")
      press(.select, settle: 0.8)
    }
    XCTAssertTrue(any("reset-confirm").waitForExistence(timeout: 5), "Reset did not ask again. \(snapshot())")
    XCTAssertTrue(faceLabel().hasPrefix("Time,"), "The timer changed before Yes. \(snapshot())")
    if !focused("confirm-reset-yes") {
      XCTAssertTrue(
        nudge("confirm-reset-yes", directions: [.down, .up], limit: 4),
        "Could not focus Yes. \(snapshot())"
      )
    }
    press(.select, settle: 0.8)
    let idle = waitFace(prefix: "For Time", timeout: 6)
    let startShown = any("timer-start").waitForExistence(timeout: 5)
    let startLabel = any("timer-start").label
    let clock = clockSeconds()
    XCTAssertTrue(waitGone("reset-confirm", timeout: 4), "Yes left the question open. \(snapshot())")
    XCTAssertTrue(any("timer-face").exists, "Yes left the timer. \(snapshot())")
    XCTAssertTrue(idle, "Yes did not return to For Time. face=\(faceLabel()) \(snapshot())")
    XCTAssertTrue(startShown && startLabel.contains("Start"), "Start was not shown after Yes (\(startLabel)). \(snapshot())")
    XCTAssertEqual(clock, Optional(0), "Yes clock was \(faceLabel())")
    XCTAssertFalse(any("timer-finish").exists, "Finish remained after Yes. \(snapshot())")
    return "face=\(faceLabel()) start=\(startLabel)"
  }

  private func menuPausesAndStays() -> String {
    XCTAssertTrue(any("timer-pause").waitForExistence(timeout: 10), "Pause missing before Menu. \(snapshot())")
    press(.menu, settle: 1.0)
    let paused = waitFace(containing: "Paused", timeout: 6)
    let stayed = any("timer-face").exists && app.state == .runningForeground
    let label = any("timer-pause").exists ? any("timer-pause").label : ""
    XCTAssertTrue(stayed, "Menu left the timer. state=\(app.state.rawValue) \(snapshot())")
    XCTAssertTrue(paused, "Menu did not pause. face=\(faceLabel()) \(snapshot())")
    XCTAssertTrue(label.contains("Resume"), "Menu did not show Resume (\(label)). \(snapshot())")
    return "label=\(label) face=\(faceLabel()) state=\(app.state.rawValue)"
  }

  private func secondMenuLeaves() -> String {
    press(.menu, settle: 1.0)
    let left = waitGone("timer-face", timeout: 8)
    let landed = any("screen-setup").waitForExistence(timeout: 6)
      || any("screen-wod").exists
      || any("mode-forTime").exists
    XCTAssertTrue(left, "Second Menu stayed on the timer. face=\(faceLabel()) \(snapshot())")
    XCTAssertTrue(landed, "Second Menu did not return to setup or WOD. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Second Menu backgrounded the app")
    let whereTo = any("screen-setup").exists ? "setup" : (any("screen-wod").exists ? "wod" : "other")
    return "landed=\(whereTo) state=\(app.state.rawValue)"
  }

  // MARK: - Multi-part and rounds

  private func openMultiBuilder() -> String {
    XCTAssertTrue(
      any("mode-forTime").waitForExistence(timeout: 90) || any("mode-multi").waitForExistence(timeout: 8),
      "WOD did not appear. \(snapshot())"
    )
    if !focused("mode-multi") {
      let onForTime = any("mode-forTime").exists && focused("mode-forTime")
      if focusedTab() != nil || !onForTime {
        _ = ensureTabFocused()
        press(.down, settle: 0.7)
      }
      for button in [XCUIRemote.Button.right, .right, .down, .down, .right] where !focused("mode-multi") {
        press(button, settle: 0.5)
      }
    }
    XCTAssertTrue(
      focused("mode-multi") || nudge("mode-multi", directions: [.right, .down], limit: 8),
      "Could not focus Multi-part. \(snapshot())"
    )
    press(.select, settle: 1.0)
    XCTAssertTrue(any("screen-workout").waitForExistence(timeout: 12), "Workout builder did not open. \(snapshot())")
    XCTAssertTrue(any("workout-part-0-edit").waitForExistence(timeout: 8), "Part 1 Edit was not on the builder. \(snapshot())")
    XCTAssertTrue(any("workout-summary").exists, "The builder summary was missing. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Opening the builder left the app")
    return "focus=\(focusedIdentifier()) summary=\(any("workout-summary").label)"
  }

  private func builderFocusLandsOnEdit() -> String {
    let preferred = waitFocus("workout-part-0-edit", timeout: 6)
    if !preferred {
      XCTAssertTrue(focusLanded(), "The builder opened with nothing focused. \(snapshot())")
      let found = walk(.up, until: { focused("workout-part-0-edit") }, limit: 8)
        || walk(.down, until: { focused("workout-part-0-edit") }, limit: 16)
      XCTAssertTrue(found, "Could not reach Edit from \(focusedIdentifier()). \(snapshot())")
    }
    XCTAssertTrue(focused("workout-part-0-edit"), "Focus did not land on Edit. \(snapshot())")
    XCTAssertTrue(any("workout-part-0-edit").hasFocus, "Edit was not the focused element. \(snapshot())")
    return "preferred=\(preferred) \(focusedIdentifier())"
  }

  private func rightSkipsDisabledMoveUp() -> String {
    XCTAssertTrue(focused("workout-part-0-edit"), "Right was not taken from Edit. \(snapshot())")
    XCTAssertTrue(any("workout-part-0-up").exists, "Move up was not drawn. \(snapshot())")
    press(.right, settle: 0.65)
    XCTAssertFalse(focused("workout-part-0-up"), "Right focused disabled Move up. \(snapshot())")
    XCTAssertTrue(
      focused("workout-part-0-down") || waitFocus("workout-part-0-down", timeout: 2),
      "Right did not reach Move down. \(snapshot())"
    )
    XCTAssertTrue(focusLanded(), "Right left the builder with nothing focused. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Right left the app")
    press(.left, settle: 0.55)
    XCTAssertTrue(focused("workout-part-0-edit"), "Left did not return to Edit. \(snapshot())")
    return focusedIdentifier()
  }

  private func downBuilderToStart() -> String {
    XCTAssertTrue(focused("workout-part-0-edit"), "Down did not start from Edit. \(snapshot())")
    _ = walk(.down, until: { focused("workout-start") }, limit: 24)
    // Off is the left chip of the last row and Start is centered under that
    // row. If Down stalls on a lead-in chip, move toward the middle and try again.
    if !focused("workout-start") && focusedIdentifier().contains("workout-lead-in") {
      _ = walk(.right, until: { focused("workout-start") }, limit: 3)
      if !focused("workout-start") {
        press(.down, settle: 0.7)
      }
    }
    XCTAssertTrue(focused("workout-start"), "Down did not reach Start. \(snapshot())")
    let startLabel = any("workout-start").exists ? any("workout-start").label : ""
    XCTAssertTrue(startLabel.contains("Start"), "Start label was \(startLabel). \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Down left the app")
    return focusedIdentifier()
  }

  private func upFromBuilderStart() -> String {
    XCTAssertTrue(focused("workout-start"), "Up was not taken from Start. \(snapshot())")
    press(.up, settle: 0.7)
    if focused("workout-start") {
      press(.up, settle: 0.7)
    }
    XCTAssertTrue(
      focusedIdentifier().contains("workout-lead-in"),
      "Up from Start did not return to the lead-in row. \(snapshot())"
    )
    XCTAssertTrue(focusLanded(), "Up left the builder with nothing focused. \(snapshot())")
    XCTAssertTrue(any("screen-workout").exists, "Up left the builder. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Up left the app")
    return focusedIdentifier()
  }

  private func openPartEditor(part: Int, titleParts: [String]) -> String {
    let edit = "workout-part-\(part)-edit"
    XCTAssertTrue(any(edit).waitForExistence(timeout: 6), "\(edit) was not on the builder. \(snapshot())")
    // Up from Start lands on the rightmost lead-in chip. That chip's Up can
    // miss the add-part row, so slide to the left edge before climbing.
    if !focused(edit) {
      _ = walk(.left, until: { focused(edit) }, limit: 8)
    }
    if !focused(edit) {
      _ = walk(.up, until: { focused(edit) }, limit: 28)
    }
    if !focused(edit) {
      _ = walk(.down, until: { focused(edit) }, limit: 12)
    }
    XCTAssertTrue(focused(edit), "Could not focus \(edit). \(snapshot())")
    press(.select, settle: 1.0)
    let opened = any("screen-setup").waitForExistence(timeout: 12)
    XCTAssertTrue(opened, "Part editor did not open. \(snapshot())")
    let title = opened ? any("screen-setup").label : ""
    for piece in titleParts {
      XCTAssertTrue(title.contains(piece), "Part editor title was \(title). \(snapshot())")
    }
    XCTAssertFalse(any("lead-in-minutes-dec").exists, "The part editor still showed lead-in. \(snapshot())")
    XCTAssertTrue(any("start-timer").waitForExistence(timeout: 6), "Save part was missing. \(snapshot())")
    XCTAssertTrue(any("start-timer").label.contains("Save part"), "Button was \(any("start-timer").label). \(snapshot())")
    XCTAssertTrue(focusLanded(), "The part editor opened with nothing focused. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Opening the part editor left the app")
    return "title=\(title) focus=\(focusedIdentifier())"
  }

  private func assertEditorFocus(_ ids: [String]) -> String {
    if !ids.contains(where: { focused($0) }) {
      _ = walk(.down, until: { ids.contains { focused($0) } }, limit: 8)
    }
    if !ids.contains(where: { focused($0) }) {
      _ = walk(.up, until: { ids.contains { focused($0) } }, limit: 8)
    }
    XCTAssertTrue(focusLanded(), "The part editor had nothing focused. \(snapshot())")
    XCTAssertTrue(ids.contains { focused($0) }, "Focus did not land on \(ids.joined(separator: ", ")). \(snapshot())")
    XCTAssertFalse(focused("start-timer"), "The part editor opened on Save part. \(snapshot())")
    return focusedIdentifier()
  }

  private func downToSave(from ids: [String]) -> String {
    if !ids.contains(where: { focused($0) }) {
      _ = walk(.down, until: { ids.contains { focused($0) } }, limit: 12)
    }
    if !ids.contains(where: { focused($0) }) {
      _ = walk(.up, until: { ids.contains { focused($0) } }, limit: 8)
    }
    XCTAssertTrue(ids.contains { focused($0) }, "Could not focus \(ids.joined(separator: ", ")). \(snapshot())")
    _ = walk(.down, until: { focused("start-timer") }, limit: 4)
    XCTAssertTrue(
      focused("start-timer") || waitFocus("start-timer", timeout: 3),
      "Down did not reach Save part. \(snapshot())"
    )
    XCTAssertTrue(any("start-timer").label.contains("Save part"), "Save part label was \(any("start-timer").label). \(snapshot())")
    XCTAssertTrue(any("screen-setup").exists, "Down left the part editor. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Down left the app")
    return focusedIdentifier()
  }

  private func upFromSave(to ids: [String]) -> String {
    XCTAssertTrue(focused("start-timer"), "Up was not taken from Save part. \(snapshot())")
    press(.up, settle: 0.75)
    if !ids.contains(where: { focused($0) }) {
      press(.up, settle: 0.7)
    }
    let back = ids.contains { focused($0) }
    XCTAssertTrue(back, "Up from Save part did not return to \(ids.joined(separator: ", ")). \(snapshot())")
    XCTAssertFalse(focused("start-timer"), "Up stayed on Save part. \(snapshot())")
    XCTAssertTrue(focusLanded(), "Up left the part editor with nothing focused. \(snapshot())")
    XCTAssertTrue(any("screen-setup").exists, "Up left the part editor. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Up left the app")
    return focusedIdentifier()
  }

  private func menuBackToBuilder() -> String {
    press(.menu, settle: 1.0)
    let leftEditor = waitGone("screen-setup", timeout: 8)
    let builder = any("screen-workout").waitForExistence(timeout: 6)
    XCTAssertTrue(leftEditor, "Menu stayed in the part editor. \(snapshot())")
    XCTAssertTrue(builder, "Menu did not return to the builder. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Menu left the app. state=\(app.state.rawValue)")
    XCTAssertTrue(waitForSomeFocus(timeout: 6), "The builder had nothing focused after Menu. \(snapshot())")
    return focusedIdentifier()
  }

  private func focusAddChip(_ id: String) {
    if focused(id) { return }
    let onRow = walk(.down, until: { focusedIdentifier().contains("workout-add-") }, limit: 28)
      || walk(.up, until: { focusedIdentifier().contains("workout-add-") }, limit: 16)
    XCTAssertTrue(onRow, "Could not reach the add-part row. \(snapshot())")
    if !focused(id) {
      _ = walk(.right, until: { focused(id) }, limit: 6)
    }
    if !focused(id) {
      _ = walk(.left, until: { focused(id) }, limit: 6)
    }
    XCTAssertTrue(focused(id), "Could not focus \(id). \(snapshot())")
  }

  private func addForTimeBeforeAnotherPart() -> String {
    focusAddChip("workout-add-forTime")
    press(.select, settle: 0.9)
    XCTAssertTrue(any("workout-part-3-edit").waitForExistence(timeout: 8), "For Time was not added. \(snapshot())")
    XCTAssertTrue(waitForSomeFocus(timeout: 6), "Adding For Time left nothing focused. \(snapshot())")
    focusAddChip("workout-add-amrap")
    press(.select, settle: 0.9)
    XCTAssertTrue(any("workout-part-4-edit").waitForExistence(timeout: 8), "The part after For Time was not added. \(snapshot())")
    XCTAssertTrue(waitForSomeFocus(timeout: 6), "Adding a part left nothing focused. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Adding a part left the app")
    return focusedIdentifier()
  }

  private func openCappedForTimeEditor() -> String {
    let opened = openPartEditor(part: 3, titleParts: ["Part 4", "For Time"])
    XCTAssertTrue(any("part-cap-required").waitForExistence(timeout: 4), "The cap requirement was missing. \(snapshot())")
    XCTAssertTrue(
      any("part-cap-required").label.contains("needs a cap"),
      "Cap copy was \(any("part-cap-required").label). \(snapshot())"
    )
    XCTAssertTrue(any("cap-minutes-dec").waitForExistence(timeout: 4), "The cap stepper was missing. \(snapshot())")
    let capIds = ["cap-minutes-dec", "cap-minutes-inc", "cap-seconds-dec", "cap-seconds-inc"]
    if !capIds.contains(where: { focused($0) }) {
      _ = walk(.down, until: { capIds.contains { focused($0) } }, limit: 6)
    }
    let onCap = capIds.contains { focused($0) }
    XCTAssertTrue(onCap, "Focus did not land on the cap. \(snapshot())")
    return "\(opened) cap=\(focusedIdentifier())"
  }

  private func menuLeavesBuilder() -> String {
    press(.menu, settle: 1.0)
    let left = waitGone("screen-workout", timeout: 8)
    let home = any("mode-multi").waitForExistence(timeout: 6) || any("screen-wod").exists || any("mode-forTime").exists
    XCTAssertTrue(left, "Menu stayed on the builder. \(snapshot())")
    XCTAssertTrue(home, "Menu did not return to WOD. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Menu left the app. state=\(app.state.rawValue)")
    XCTAssertTrue(waitForSomeFocus(timeout: 6), "WOD had nothing focused after leaving the builder. \(snapshot())")
    return focusedIdentifier()
  }

  private func leadInIgnoresUp() -> String {
    guard faceLabel().hasPrefix("Get ready") else {
      return "lead-in already finished face=\(faceLabel())"
    }
    press(.up, settle: 0.5)
    let duringLeadIn = roundReadout()
    XCTAssertFalse(duringLeadIn.contains("R1"), "Up counted a round during the lead-in. readout=\(duringLeadIn) \(snapshot())")
    XCTAssertFalse(any("timer-count").exists, "Up showed a count during the lead-in. \(snapshot())")
    XCTAssertTrue(any("timer-face").exists, "Up left the timer during the lead-in. \(snapshot())")
    XCTAssertTrue(focusLanded(), "Up during the lead-in left nothing focused. \(snapshot())")
    assertCanReturnToTransport("Up during the lead-in")
    return "face=\(faceLabel()) focus=\(focusedIdentifier())"
  }

  private func countOneRound(expected: String) -> String {
    Thread.sleep(forTimeInterval: 1.3)
    let before = roundReadout()
    press(.up, settle: 0.45)
    let markers = expected == "R1" ? ["R1", "Round 2"] : ["R2", "Round 3"]
    let shown = waitRoundReadout(timeout: 4) { text in markers.contains { text.contains($0) } }
    let label = roundReadout()
    XCTAssertTrue(shown, "Up did not show \(expected). before=\(before) now=\(label) \(snapshot())")
    XCTAssertTrue(any("timer-face").exists, "Up left the timer. \(snapshot())")
    XCTAssertTrue(focusLanded(), "Up left nothing focused. \(snapshot())")
    XCTAssertFalse(focusedIdentifier().contains("round-summary"), "Up focused the summary. \(snapshot())")
    assertCanReturnToTransport("Up")
    XCTAssertEqual(app.state, .runningForeground, "Up left the app")
    return "readout=\(label) focus=\(focusedIdentifier())"
  }

  private func undoLastRound(gone: String, kept: String) -> String {
    Thread.sleep(forTimeInterval: 0.4)
    press(.down, settle: 0.5)
    let updated = waitRoundReadout(timeout: 4) { text in
      (text.contains("R1") || text.contains("Round 2")) && !text.contains("R2") && !text.contains("Round 3")
    }
    let label = roundReadout()
    XCTAssertTrue(updated, "Down did not undo \(gone). readout=\(label) \(snapshot())")
    XCTAssertTrue(any("timer-face").exists, "Down left the timer. \(snapshot())")
    XCTAssertTrue(focusLanded(), "Down left nothing focused. \(snapshot())")
    assertCanReturnToTransport("Down")
    XCTAssertEqual(app.state, .runningForeground, "Down left the app")
    return "readout=\(label) focus=\(focusedIdentifier())"
  }

  private func finishShowsSummary() -> String {
    if faceLabel().contains("Paused") == false {
      if !focused("timer-pause") { _ = nudge("timer-pause", directions: [.left, .right, .down], limit: 6) }
      press(.select, settle: 0.7)
      XCTAssertTrue(waitFace(containing: "Paused", timeout: 6), "Could not pause before Finish. \(snapshot())")
    }
    XCTAssertTrue(nudge("timer-finish", directions: [.right, .left], limit: 4), "Could not focus Finish. \(snapshot())")
    press(.select, settle: 0.8)
    XCTAssertTrue(waitFace(prefix: "Time,", timeout: 6), "Finish did not finish the clock. face=\(faceLabel()) \(snapshot())")
    XCTAssertTrue(any("round-summary").waitForExistence(timeout: 6), "The finish summary did not appear. \(snapshot())")
    let headline = any("round-summary-headline")
    let headlineShown = headline.waitForExistence(timeout: 4)
    let headlineText = headline.exists ? headline.label : roundReadout()
    XCTAssertTrue(headlineShown, "The summary headline was missing. \(snapshot())")
    XCTAssertTrue(headlineText.contains("1 round"), "Summary headline was \(headlineText). \(snapshot())")
    XCTAssertFalse(any("round-summary").exists && any("round-summary").hasFocus, "The finish summary took focus. \(snapshot())")
    XCTAssertFalse(focusedIdentifier().contains("round-summary"), "Focus landed inside the summary. \(snapshot())")
    return "headline=\(headline.label) focus=\(focusedIdentifier())"
  }

  private func summaryFocusStaysOnButtons() -> String {
    let onButton = waitFocus("timer-start", timeout: 5) || focused("timer-reset") || focused("timer-pause")
    XCTAssertTrue(onButton, "The finished clock did not focus a button. \(snapshot())")
    XCTAssertTrue(focusLanded(), "The finished clock had nothing focused. \(snapshot())")
    XCTAssertFalse(any("round-summary").exists && any("round-summary").hasFocus, "The summary was focused. \(snapshot())")
    let again = any("timer-start").exists ? any("timer-start").label : ""
    XCTAssertTrue(again.contains("Go again"), "Go again was \(again). \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "The summary left the app")
    return focusedIdentifier()
  }

  private func moveAcrossFinishedButtons() -> String {
    if !focused("timer-reset") {
      XCTAssertTrue(
        nudge("timer-reset", directions: [.right, .left], limit: 4),
        "Could not move to Reset beside the summary. \(snapshot())"
      )
    }
    press(.left, settle: 0.55)
    if !focused("timer-start") {
      press(.left, settle: 0.55)
    }
    XCTAssertTrue(
      focused("timer-start") || nudge("timer-start", directions: [.left, .right], limit: 3),
      "Could not move back to Go again. \(snapshot())"
    )
    XCTAssertFalse(focusedIdentifier().contains("round-summary"), "Moving beside the summary entered it. \(snapshot())")
    XCTAssertTrue(any("round-summary").exists, "The summary left while moving between buttons. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Moving beside the summary left the app")
    return focusedIdentifier()
  }

  private func menuLeavesFinishedTimer() -> String {
    press(.menu, settle: 1.0)
    let left = waitGone("timer-face", timeout: 8)
    let setup = any("screen-setup").waitForExistence(timeout: 6)
    XCTAssertTrue(left, "Menu stayed on the finished timer. face=\(faceLabel()) \(snapshot())")
    XCTAssertTrue(setup, "Menu did not return to setup. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Menu left the app. state=\(app.state.rawValue)")
    XCTAssertTrue(waitForSomeFocus(timeout: 6), "Setup had nothing focused after the summary. \(snapshot())")
    return focusedIdentifier()
  }

  private func menuLeavesSetup() -> String {
    press(.menu, settle: 1.0)
    let left = waitGone("screen-setup", timeout: 8)
    let home = any("mode-forTime").waitForExistence(timeout: 6) || any("screen-wod").exists
    XCTAssertTrue(left, "Menu stayed on setup. \(snapshot())")
    XCTAssertTrue(home, "Menu did not return to WOD. \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Menu left the app. state=\(app.state.rawValue)")
    XCTAssertTrue(waitForSomeFocus(timeout: 6), "WOD had nothing focused after setup. \(snapshot())")
    return focusedIdentifier()
  }

  @discardableResult
  private func walk(_ direction: XCUIRemote.Button, until match: () -> Bool, limit: Int) -> Bool {
    var previous = focusedIdentifier()
    var same = 0
    for _ in 0..<limit {
      if match() { return true }
      press(direction, settle: 0.5)
      let now = focusedIdentifier()
      XCTAssertTrue(focusLanded(), "The remote left nothing focused. \(snapshot())")
      XCTAssertEqual(app.state, .runningForeground, "The remote left the app")
      if now == previous {
        same += 1
        // A few repeats are a scroll that has not moved focus yet.
        if same >= 8 { return match() }
      } else {
        same = 0
        previous = now
      }
    }
    return match()
  }

  private func assertCanReturnToTransport(_ action: String) {
    if transportFocused() { return }
    let recovered = nudge("timer-pause", directions: [.down, .left, .right, .up], limit: 6)
      || nudge("timer-finish", directions: [.right, .left, .down], limit: 4)
      || nudge("timer-start", directions: [.left, .right, .down], limit: 4)
    XCTAssertTrue(recovered, "\(action) left focus on \(focusedIdentifier()) and the remote could not return to the buttons. \(snapshot())")
  }

  private func transportFocused() -> Bool {
    focused("timer-pause") || focused("timer-finish") || focused("timer-reset") || focused("timer-start")
  }

  private func focusLanded() -> Bool {
    let id = focusedIdentifier()
    return id != "none" && !id.hasPrefix("(no id)")
  }

  private func waitForSomeFocus(timeout: TimeInterval) -> Bool {
    let deadline = Date().addingTimeInterval(timeout)
    while Date() < deadline {
      if focusLanded() { return true }
      Thread.sleep(forTimeInterval: 0.2)
    }
    return focusLanded()
  }

  /// Live round line and the split list. Both carry their own accessibility identifier.
  private func roundReadout() -> String {
    var parts: [String] = []
    for id in ["timer-count", "timer-splits"] {
      let element = any(id)
      if element.exists { parts.append(element.label) }
    }
    return parts.joined(separator: " ")
  }

  private func waitRoundReadout(timeout: TimeInterval, matches: (String) -> Bool) -> Bool {
    let deadline = Date().addingTimeInterval(timeout)
    while Date() < deadline {
      if matches(roundReadout()) { return true }
      Thread.sleep(forTimeInterval: 0.25)
    }
    return matches(roundReadout())
  }

  // MARK: - Navigation

  private func showIntervalPresets() -> String {
    _ = ensureTabFocused()
    for _ in 0..<4 where !any("screen-wod").exists && !any("mode-intervals").exists {
      press(.left, settle: 0.7)
    }
    XCTAssertTrue(
      nudge("mode-intervals", directions: [.down, .right, .left], limit: 8),
      "Could not focus Intervals. \(snapshot())"
    )
    press(.select, settle: 0.9)
    XCTAssertTrue(any("screen-setup").waitForExistence(timeout: 12), "Intervals setup did not open. \(snapshot())")
    for id in ["interval-preset-tabata", "interval-preset-bjj", "interval-preset-boxing", "interval-preset-mma", "interval-preset-muay-thai"] {
      XCTAssertTrue(any(id).waitForExistence(timeout: 4), "\(id) was not on Intervals. \(snapshot())")
    }
    return "presets=\(any("interval-preset-tabata").label)"
  }

  private func onModeGrid() -> Bool {
    for id in ["mode-forTime", "mode-amrap", "mode-emom", "mode-intervals", "mode-countdown", "mode-multi"] where focused(id) {
      return true
    }
    return false
  }

  /// Timers is a 3-column grid. Right on the tab bar opens Help, so this
  /// steps into the grid first and never presses Right while a tab is focused.
  private func openSetupMode(_ id: String, screen: String) -> String {
    _ = ensureTabFocused()
    for _ in 0..<4 where !any("screen-wod").exists && !any(id).exists {
      press(.left, settle: 0.7)
    }
    if focusedTab() != nil {
      press(.down, settle: 0.55)
    }
    if !focused(id) && onModeGrid() {
      for _ in 0..<2 {
        if focused(id) || !onModeGrid() { break }
        press(.right, settle: 0.4)
      }
    }
    if !focused(id) && onModeGrid() {
      for _ in 0..<2 where onModeGrid() && !focused(id) {
        press(.left, settle: 0.35)
      }
      if onModeGrid() && !focused(id) {
        press(.down, settle: 0.45)
      }
      for _ in 0..<2 {
        if focused(id) || !onModeGrid() { break }
        press(.right, settle: 0.4)
      }
    }
    XCTAssertTrue(focused(id), "Could not focus \(id). \(snapshot())")
    press(.select, settle: 0.9)
    XCTAssertTrue(any(screen).waitForExistence(timeout: 12), "\(id) setup did not open. \(snapshot())")
    XCTAssertTrue(waitForSomeFocus(timeout: 6), "\(id) opened with nothing focused. \(snapshot())")
    return "focus=\(focusedIdentifier())"
  }

  private func downUntilStart(_ startId: String) -> String {
    let began = focusedIdentifier()
    for _ in 0..<16 where !focused(startId) {
      press(.down, settle: 0.5)
    }
    XCTAssertTrue(focused(startId), "Down from \(began) did not reach \(startId). \(snapshot())")
    XCTAssertEqual(app.state, .runningForeground, "Down left the app")
    return "from=\(began) focus=\(focusedIdentifier())"
  }

  private func openTabataSetup() -> String {
    if any("screen-setup").exists && any("lead-in-minutes-dec").exists {
      return "already on setup"
    }
    _ = ensureTabFocused()
    for _ in 0..<4 where !any("screen-wod").exists && !any("mode-intervals").exists {
      press(.left, settle: 0.7)
    }
    XCTAssertTrue(
      nudge("mode-intervals", directions: [.down, .right, .left], limit: 10),
      "Could not focus Intervals. \(snapshot())"
    )
    press(.select, settle: 0.9)
    XCTAssertTrue(any("screen-setup").waitForExistence(timeout: 12), "Intervals setup did not open. \(snapshot())")
    XCTAssertTrue(any("lead-in-minutes-dec").waitForExistence(timeout: 8), "Lead-in minus missing. \(snapshot())")
    return "face=\(focusedIdentifier())"
  }

  private func leadInFocused() -> Bool {
    for id in ["lead-in-minutes-dec", "lead-in-minutes-inc", "lead-in-seconds-dec", "lead-in-seconds-inc"] where focused(id) {
      return true
    }
    return false
  }

  @discardableResult
  private func startForTime() -> String {
    if any("timer-pause").exists || any("timer-face").exists {
      return "already on timer"
    }
    if !any("screen-setup").exists {
      _ = ensureTabFocused()
      for _ in 0..<4 where !any("screen-wod").exists && !any("mode-forTime").exists {
        press(.left, settle: 0.7)
      }
      XCTAssertTrue(nudge("mode-forTime", directions: [.down, .left], limit: 8), "Could not focus For Time. \(snapshot())")
      press(.select, settle: 0.9)
      XCTAssertTrue(any("screen-setup").waitForExistence(timeout: 12), "Setup did not open. \(snapshot())")
    }
    XCTAssertTrue(nudge("start-timer", directions: [.down, .right], limit: 16), "Could not focus Start. \(snapshot())")
    press(.select, settle: 0.9)
    XCTAssertTrue(any("timer-face").waitForExistence(timeout: 15), "Timer did not open. \(snapshot())")
    return "face=\(faceLabel())"
  }

  private func startAgainIfNeeded() -> String {
    if any("timer-pause").exists && faceLabel().contains("Paused") == false && faceLabel().hasPrefix("For Time") == false {
      return "already running"
    }
    if any("timer-start").exists {
      XCTAssertTrue(nudge("timer-start", directions: [.left, .right, .up], limit: 4), "Could not focus Start. \(snapshot())")
      press(.select, settle: 0.8)
      XCTAssertTrue(any("timer-pause").waitForExistence(timeout: 10), "Start did not run the clock. \(snapshot())")
      return "restarted face=\(faceLabel())"
    }
    return startForTime()
  }

  @discardableResult
  private func ensureTabFocused() -> String? {
    if let tab = focusedTab() { return tab }
    for _ in 0..<10 {
      press(.up, settle: 0.55)
      if let tab = focusedTab() { return tab }
    }
    return nil
  }

  private func focusedTab() -> String? {
    for id in ["tab-wod", "tab-settings", "tab-help"] where focused(id) {
      return id
    }
    return nil
  }

  private func tabSelected(_ id: String) -> Bool {
    let tab = any(id)
    return tab.exists && tab.isSelected
  }

  @discardableResult
  private func nudge(_ id: String, directions: [XCUIRemote.Button], limit: Int) -> Bool {
    if focused(id) { return true }
    if !any(id).exists { return false }
    for _ in 0..<limit {
      for direction in directions {
        press(direction, settle: 0.4)
        if focused(id) { return true }
      }
    }
    return focused(id)
  }

  // MARK: - Remote and queries

  private func press(_ button: XCUIRemote.Button, settle: TimeInterval) {
    remote.press(button)
    Thread.sleep(forTimeInterval: settle)
  }

  private func openUpdateCheckLink(_ raw: String) {
    guard let url = URL(string: raw) else {
      XCTFail("Bad update check URL \(raw)")
      return
    }
    app.open(url)
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 12), "App did not return after the update check link")
    Thread.sleep(forTimeInterval: 0.8)
  }

  private func any(_ id: String) -> XCUIElement {
    app.descendants(matching: .any)[id]
  }

  private func focused(_ id: String) -> Bool {
    let element = any(id)
    return element.exists && element.hasFocus
  }

  private func waitResumeFocused(timeout: TimeInterval = 6) -> Bool {
    let deadline = Date().addingTimeInterval(timeout)
    while Date() < deadline {
      let button = any("timer-pause")
      if button.exists && button.hasFocus && button.label.contains("Resume") { return true }
      Thread.sleep(forTimeInterval: 0.2)
    }
    let button = any("timer-pause")
    return button.exists && button.hasFocus && button.label.contains("Resume")
  }

  private func waitFocus(_ id: String, timeout: TimeInterval) -> Bool {
    let element = any(id)
    if element.exists && element.hasFocus { return true }
    let expectation = XCTNSPredicateExpectation(predicate: NSPredicate(format: "hasFocus == true"), object: element)
    return XCTWaiter().wait(for: [expectation], timeout: timeout) == .completed
  }

  private func faceLabel() -> String {
    let face = any("timer-face")
    return face.exists ? face.label : ""
  }

  private func waitFace(prefix: String, timeout: TimeInterval) -> Bool {
    waitFace(timeout: timeout) { $0.hasPrefix(prefix) }
  }

  private func waitFace(containing needle: String, timeout: TimeInterval) -> Bool {
    waitFace(timeout: timeout) { $0.contains(needle) }
  }

  private func waitFace(timeout: TimeInterval, matches: (String) -> Bool) -> Bool {
    let deadline = Date().addingTimeInterval(timeout)
    while Date() < deadline {
      if matches(faceLabel()) { return true }
      Thread.sleep(forTimeInterval: 0.25)
    }
    return matches(faceLabel())
  }

  private func waitGone(_ id: String, timeout: TimeInterval) -> Bool {
    let element = any(id)
    if !element.exists { return true }
    let expectation = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: element)
    return XCTWaiter().wait(for: [expectation], timeout: timeout) == .completed
  }

  private func clockSeconds() -> Int? {
    guard let range = faceLabel().range(of: #"(\d{1,2}):(\d{2})"#, options: .regularExpression) else { return nil }
    let token = String(faceLabel()[range])
    let parts = token.split(separator: ":")
    guard parts.count == 2, let minutes = Int(parts[0]), let seconds = Int(parts[1]) else { return nil }
    return minutes * 60 + seconds
  }

  private func clockHeld(from start: Int?) -> Bool {
    guard let start else { return false }
    Thread.sleep(forTimeInterval: 1.6)
    return clockSeconds() == start
  }

  private func waitClockChange(from start: Int?, timeout: TimeInterval) -> Bool {
    guard let start else { return false }
    let deadline = Date().addingTimeInterval(timeout)
    while Date() < deadline {
      if let now = clockSeconds(), now != start { return true }
      Thread.sleep(forTimeInterval: 0.3)
    }
    return false
  }

  private func focusedIdentifier() -> String {
    let focused = app.descendants(matching: .any).matching(NSPredicate(format: "hasFocus == true"))
    guard focused.firstMatch.exists else { return "none" }
    let element = focused.firstMatch
    let identifier = element.identifier.isEmpty ? "(no id)" : element.identifier
    return "\(identifier) [\(element.label)]"
  }

  private func snapshot() -> String {
    "focus=\(focusedIdentifier()) face=\(faceLabel()) fg=\(app.state == .runningForeground)"
  }

  private func step(_ name: String, body: () -> String) {
    XCTContext.runActivity(named: name) { _ in
      let before = testRun?.failureCount ?? 0
      let detail = body()
      let failed = (testRun?.failureCount ?? 0) > before
      let status = failed ? "fail" : "pass"
      let line = "\(status)\t\(name)\t\(detail)"
      lines.append(line)
      print("APPLETV_STEP \(line)")
      let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      shot.name = name
      shot.lifetime = .keepAlways
      add(shot)
    }
  }
}
