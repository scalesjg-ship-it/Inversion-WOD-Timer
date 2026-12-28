require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  # Expo autolinking uses this filename as the CocoaPods pod name.
  # s.name has to match or `pod install` rejects the spec.
  s.name           = 'AmericanaBeatMeter'
  s.version        = package['version']
  s.summary        = package['description']
  s.description    = package['description']
  s.license        = { :type => 'UNLICENSED' }
  s.author         = 'Americana'
  s.homepage       = 'https://github.com/scalesjg-ship-it/Inversion-WOD-Timer'
  s.platforms      = {
    :ios => '16.4',
    :tvos => '15.0'
  }
  s.swift_version  = '5.9'
  s.source         = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.{h,m,swift}'
  s.frameworks = 'AVFoundation'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule',
    'SWIFT_OBJC_BRIDGING_HEADER' => '$(PODS_TARGET_SRCROOT)/AmericanaBeatMeter-Bridging-Header.h'
  }
end
