// license:GPLv3+

#import <UIKit/UIKit.h>
#import <QuartzCore/QuartzCore.h>
#import <AVFoundation/AVFoundation.h>

#include "AppleMedia.h"

#include "jsrt.h"

#include <algorithm>
#include <fstream>
#include <atomic>
#include <chrono>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace
{

struct Shared
{
   std::mutex mutex;
   std::vector<uint8_t> pixels;
   uint32_t width = 0;
   uint32_t height = 0;
   bool fresh = false;
   std::atomic<jsrt*> rt { nullptr };
};

void Log(void*, int level, const char* message)
{
   NSLog(@"[jsrt:%d] %s", level, message);
}

std::string Arg(NSArray<NSString*>* args, NSString* name, const char* fallback)
{
   const NSUInteger i = [args indexOfObject:name];
   if (i != NSNotFound && i + 1 < args.count)
      return args[i + 1].UTF8String;
   return fallback;
}

void Run(Shared* shared, std::string root, std::string script, std::string font, uint32_t width, uint32_t height)
{
   jsrt_config cfg {};
   cfg.asset_root = root.c_str();
   cfg.default_font = font.c_str();
   cfg.width = width;
   cfg.height = height;
   cfg.log = Log;
   cfg.media = AppleMediaApi();
   cfg.audio_rate = 48000;
   const auto start = std::chrono::steady_clock::now();
   jsrt* rt = jsrt_create(&cfg);
   shared->rt = rt;
   if (jsrt_eval_file(rt, script.c_str()) != 0)
      NSLog(@"[demo] failed to run %s", script.c_str());
   NSLog(@"[demo] started %s in %.1f ms", script.c_str(), std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count());
   std::vector<std::pair<double, std::string>> scriptMessages;
   {
      std::ifstream f(root + "/" + script.substr(0, script.rfind('.')) + ".messages");
      std::string line;
      while (std::getline(f, line))
      {
         const size_t sp = line.find(' ');
         if (sp != std::string::npos)
            scriptMessages.emplace_back(atof(line.substr(0, sp).c_str()), line.substr(sp + 1));
      }
   }
   size_t nextMessage = 0;
   const double period = 1000.0 / 60.0;
   double next = 0, statSum = 0, statMax = 0;
   int statTicks = 0, statFrames = 0;
   auto statStart = std::chrono::steady_clock::now();
   while (true)
   {
      const auto tickStart = std::chrono::steady_clock::now();
      const double now = std::chrono::duration<double, std::milli>(tickStart - start).count();
      while (nextMessage < scriptMessages.size() && scriptMessages[nextMessage].first <= now)
         jsrt_post_message(rt, scriptMessages[nextMessage++].second.c_str());
      const int fresh = jsrt_tick(rt, now);
      const double tickMs = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - tickStart).count();
      statSum += tickMs;
      statMax = std::max(statMax, tickMs);
      statTicks++;
      const uint8_t* px;
      uint32_t w, h, stride;
      if (fresh && jsrt_frame(rt, &px, &w, &h, &stride))
      {
         std::lock_guard<std::mutex> lock(shared->mutex);
         shared->pixels.resize(static_cast<size_t>(w) * h * 4);
         for (uint32_t y = 0; y < h; y++)
            memcpy(&shared->pixels[static_cast<size_t>(y) * w * 4], px + static_cast<size_t>(y) * stride, static_cast<size_t>(w) * 4);
         shared->width = w;
         shared->height = h;
         shared->fresh = true;
         statFrames++;
      }
      while (const char* m = jsrt_poll_message(rt))
         NSLog(@"[demo] message %s", m);
      const double statElapsed = std::chrono::duration<double>(std::chrono::steady_clock::now() - statStart).count();
      if (statElapsed >= 2.0)
      {
         NSLog(@"[demo] %.1f frames/s, tick avg %.2f ms, max %.2f ms", statFrames / statElapsed, statSum / statTicks, statMax);
         statSum = statMax = 0;
         statTicks = statFrames = 0;
         statStart = std::chrono::steady_clock::now();
      }
      next = std::max(next + period, now);
      const double sleepMs = next - std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
      if (sleepMs > 0)
         std::this_thread::sleep_for(std::chrono::duration<double, std::milli>(sleepMs));
   }
}

}

@interface AppDelegate : UIResponder <UIApplicationDelegate>
@end

@implementation AppDelegate

- (UISceneConfiguration*)application:(UIApplication*)application configurationForConnectingSceneSession:(UISceneSession*)session options:(UISceneConnectionOptions*)options
{
   return [[UISceneConfiguration alloc] initWithName:@"Default" sessionRole:session.role];
}

@end

@interface SceneDelegate : UIResponder <UIWindowSceneDelegate>
@property(strong, nonatomic) UIWindow* window;
@end

@implementation SceneDelegate
{
   Shared* _shared;
   CADisplayLink* _link;
   UIView* _view;
   NSThread* _thread;
   AVAudioEngine* _engine;
}

- (void)scene:(UIScene*)scene willConnectToSession:(UISceneSession*)session options:(UISceneConnectionOptions*)options
{
   self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene*)scene];
   UIViewController* vc = [UIViewController new];
   vc.view.backgroundColor = UIColor.blackColor;
   _view = [[UIView alloc] initWithFrame:vc.view.bounds];
   _view.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
   _view.layer.contentsGravity = kCAGravityResizeAspect;
   [vc.view addSubview:_view];
   self.window.rootViewController = vc;
   [self.window makeKeyAndVisible];

   NSArray<NSString*>* args = NSProcessInfo.processInfo.arguments;
   NSString* content = [NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:@"content"];
   std::string root = Arg(args, @"--root", content.UTF8String);
   std::string script = Arg(args, @"--script", "demo.js");
   std::string font = std::string(content.UTF8String) + "/default.ttf";
   uint32_t width = 1280, height = 720;
   sscanf(Arg(args, @"--size", "1280x720").c_str(), "%ux%u", &width, &height);

   _shared = new Shared();
   Shared* shared = _shared;
   _thread = [[NSThread alloc] initWithBlock:^{
      Run(shared, root, script, font, width, height);
   }];
   _thread.stackSize = 16 * 1024 * 1024;
   _thread.name = @"jsrt";
   [_thread start];

   [AVAudioSession.sharedInstance setCategory:AVAudioSessionCategoryPlayback error:nil];
   [AVAudioSession.sharedInstance setActive:YES error:nil];
   _engine = [AVAudioEngine new];
   AVAudioFormat* format = [[AVAudioFormat alloc] initStandardFormatWithSampleRate:48000 channels:2];
   AVAudioSourceNode* source = [[AVAudioSourceNode alloc] initWithFormat:format
                                                             renderBlock:^OSStatus(BOOL* silence, const AudioTimeStamp*, AVAudioFrameCount frames, AudioBufferList* out) {
                                                                float tmp[4096 * 2];
                                                                jsrt* rt = shared->rt.load();
                                                                auto* l = static_cast<float*>(out->mBuffers[0].mData);
                                                                auto* r = static_cast<float*>(out->mBuffers[out->mNumberBuffers > 1 ? 1 : 0].mData);
                                                                for (uint32_t done = 0; done < frames; done += 4096)
                                                                {
                                                                   const uint32_t n = std::min<uint32_t>(frames - done, 4096);
                                                                   if (rt)
                                                                      jsrt_audio_read(rt, tmp, n);
                                                                   else
                                                                      memset(tmp, 0, sizeof(float) * n * 2);
                                                                   for (uint32_t i = 0; i < n; i++)
                                                                   {
                                                                      l[done + i] = tmp[i * 2];
                                                                      r[done + i] = tmp[i * 2 + 1];
                                                                   }
                                                                }
                                                                *silence = NO;
                                                                return noErr;
                                                             }];
   [_engine attachNode:source];
   [_engine connect:source to:_engine.mainMixerNode format:format];
   NSError* audioError = nil;
   if (![_engine startAndReturnError:&audioError])
      NSLog(@"[demo] audio engine failed: %@", audioError);

   _link = [CADisplayLink displayLinkWithTarget:self selector:@selector(present)];
   [_link addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
}

- (void)present
{
   std::lock_guard<std::mutex> lock(_shared->mutex);
   if (!_shared->fresh)
      return;
   _shared->fresh = false;
   CFDataRef data = CFDataCreate(nullptr, _shared->pixels.data(), static_cast<CFIndex>(_shared->pixels.size()));
   CGDataProviderRef provider = CGDataProviderCreateWithCFData(data);
   CGColorSpaceRef cs = CGColorSpaceCreateDeviceRGB();
   CGImageRef image = CGImageCreate(_shared->width, _shared->height, 8, 32, _shared->width * 4, cs, static_cast<CGBitmapInfo>(kCGImageAlphaPremultipliedLast) | static_cast<CGBitmapInfo>(kCGBitmapByteOrderDefault), provider, nullptr, false,
      kCGRenderingIntentDefault);
   [CATransaction begin];
   [CATransaction setDisableActions:YES];
   _view.layer.contents = (__bridge id)image;
   [CATransaction commit];
   CGImageRelease(image);
   CGColorSpaceRelease(cs);
   CGDataProviderRelease(provider);
   CFRelease(data);
}

@end

int main(int argc, char* argv[])
{
   @autoreleasepool
   {
      return UIApplicationMain(argc, argv, nil, NSStringFromClass([AppDelegate class]));
   }
}
