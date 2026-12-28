#import <Foundation/Foundation.h>

/// Framework pods cannot use a Swift bridging header. Swift calls this C
/// function so AVAudioEngine NSExceptions do not abort the process.
BOOL BeatMeterCatchException(void (^block)(void)) {
  if (block == nil) return NO;
  @try {
    block();
    return YES;
  } @catch (__unused NSException *exception) {
    return NO;
  }
}
