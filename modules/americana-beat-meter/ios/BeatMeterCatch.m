#import "BeatMeterCatch.h"

@implementation BeatMeterCatch

+ (BOOL)run:(NS_NOESCAPE void (^)(void))block {
  if (block == nil) return NO;
  @try {
    block();
    return YES;
  } @catch (NSException *exception) {
    return NO;
  }
}

@end
