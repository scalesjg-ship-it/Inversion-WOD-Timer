#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// Runs `block` and turns an Objective-C exception into a NO return.
/// AVAudioEngine raises NSExceptions that Swift try/catch cannot catch.
@interface BeatMeterCatch : NSObject
+ (BOOL)run:(NS_NOESCAPE void (^)(void))block;
@end

NS_ASSUME_NONNULL_END
