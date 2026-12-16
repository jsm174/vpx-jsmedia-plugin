// license:GPLv3+

#import <AVFoundation/AVFoundation.h>
#import <CoreVideo/CoreVideo.h>

#include "AppleMedia.h"

#include <algorithm>
#include <cstring>
#include <vector>

namespace
{

struct AppleMedia
{
   AVURLAsset* asset = nil;
   AVAssetTrack* videoTrack = nil;
   AVAssetTrack* audioTrack = nil;
   AVAssetReader* reader = nil;
   AVAssetReaderTrackOutput* videoOut = nil;
   AVAssetReaderTrackOutput* audioOut = nil;
   CMSampleBufferRef nextVideo = nullptr;
   CMSampleBufferRef nextAudio = nullptr;
   bool videoDone = true;
   bool audioDone = true;
   uint32_t width = 0;
   uint32_t height = 0;
   std::vector<uint8_t> pixels;
   std::vector<float> samples;
};

constexpr uint32_t kMaxWidth = 1920;

void Release(CMSampleBufferRef& b)
{
   if (b)
      CFRelease(b);
   b = nullptr;
}

bool Start(AppleMedia* m, double position)
{
   Release(m->nextVideo);
   Release(m->nextAudio);
   [m->reader cancelReading];
   NSError* error = nil;
   m->reader = [AVAssetReader assetReaderWithAsset:m->asset error:&error];
   if (!m->reader)
      return false;
   if (position > 0)
      m->reader.timeRange = CMTimeRangeMake(CMTimeMakeWithSeconds(position, 600), kCMTimePositiveInfinity);
   m->videoOut = nil;
   m->audioOut = nil;
   if (m->videoTrack)
   {
      NSDictionary* settings = @{
         (id)kCVPixelBufferPixelFormatTypeKey : @(kCVPixelFormatType_32BGRA),
         (id)kCVPixelBufferWidthKey : @(m->width),
         (id)kCVPixelBufferHeightKey : @(m->height),
      };
      m->videoOut = [AVAssetReaderTrackOutput assetReaderTrackOutputWithTrack:m->videoTrack outputSettings:settings];
      m->videoOut.alwaysCopiesSampleData = NO;
      [m->reader addOutput:m->videoOut];
   }
   if (m->audioTrack)
   {
      NSDictionary* settings = @{
         AVFormatIDKey : @(kAudioFormatLinearPCM),
         AVLinearPCMIsFloatKey : @YES,
         AVLinearPCMBitDepthKey : @32,
         AVLinearPCMIsNonInterleaved : @NO,
         AVLinearPCMIsBigEndianKey : @NO,
         AVNumberOfChannelsKey : @2,
         AVSampleRateKey : @48000,
      };
      m->audioOut = [AVAssetReaderTrackOutput assetReaderTrackOutputWithTrack:m->audioTrack outputSettings:settings];
      m->audioOut.alwaysCopiesSampleData = NO;
      [m->reader addOutput:m->audioOut];
   }
   m->videoDone = m->videoOut == nil;
   m->audioDone = m->audioOut == nil;
   return [m->reader startReading];
}

void* Open(void*, const char* path)
{
   @autoreleasepool
   {
      NSURL* url = [NSURL fileURLWithPath:[NSString stringWithUTF8String:path]];
      if (![[NSFileManager defaultManager] fileExistsAtPath:url.path])
         return nullptr;
      auto* m = new AppleMedia();
      m->asset = [AVURLAsset URLAssetWithURL:url options:@{ AVURLAssetPreferPreciseDurationAndTimingKey : @YES }];
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
      m->videoTrack = [m->asset tracksWithMediaType:AVMediaTypeVideo].firstObject;
      m->audioTrack = [m->asset tracksWithMediaType:AVMediaTypeAudio].firstObject;
#pragma clang diagnostic pop
      if (m->videoTrack)
      {
         CGSize size = CGSizeApplyAffineTransform(m->videoTrack.naturalSize, m->videoTrack.preferredTransform);
         double w = std::abs(size.width), h = std::abs(size.height);
         if (w > kMaxWidth)
         {
            h = h * kMaxWidth / w;
            w = kMaxWidth;
         }
         m->width = static_cast<uint32_t>(w) & ~1u;
         m->height = static_cast<uint32_t>(h) & ~1u;
      }
      if ((!m->videoTrack && !m->audioTrack) || !Start(m, 0))
      {
         delete m;
         return nullptr;
      }
      return m;
   }
}

int Info(void* media, jsrt_media_info* info)
{
   auto* m = static_cast<AppleMedia*>(media);
   info->duration = CMTimeGetSeconds(m->asset.duration);
   info->width = m->width;
   info->height = m->height;
   info->frame_rate = m->videoTrack ? m->videoTrack.nominalFrameRate : 0;
   info->sample_rate = m->audioTrack ? 48000 : 0;
   info->channels = m->audioTrack ? 2 : 0;
   return 0;
}

int Read(void* media, jsrt_media_unit* unit)
{
   @autoreleasepool
   {
      auto* m = static_cast<AppleMedia*>(media);
      if (!m->nextVideo && !m->videoDone)
      {
         m->nextVideo = [m->videoOut copyNextSampleBuffer];
         if (!m->nextVideo)
            m->videoDone = true;
      }
      if (!m->nextAudio && !m->audioDone)
      {
         m->nextAudio = [m->audioOut copyNextSampleBuffer];
         if (!m->nextAudio)
            m->audioDone = true;
      }
      if (!m->nextVideo && !m->nextAudio)
      {
         unit->type = m->reader.status == AVAssetReaderStatusFailed ? JSRT_MEDIA_ERROR : JSRT_MEDIA_EOF;
         return 0;
      }
      const double vt = m->nextVideo ? CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(m->nextVideo)) : 1e30;
      const double at = m->nextAudio ? CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(m->nextAudio)) : 1e30;
      if (vt <= at)
      {
         CVImageBufferRef image = CMSampleBufferGetImageBuffer(m->nextVideo);
         unit->type = JSRT_MEDIA_NONE;
         if (image)
         {
            CVPixelBufferLockBaseAddress(image, kCVPixelBufferLock_ReadOnly);
            const uint32_t w = static_cast<uint32_t>(CVPixelBufferGetWidth(image));
            const uint32_t h = static_cast<uint32_t>(CVPixelBufferGetHeight(image));
            const size_t stride = CVPixelBufferGetBytesPerRow(image);
            const auto* base = static_cast<const uint8_t*>(CVPixelBufferGetBaseAddress(image));
            m->pixels.resize(static_cast<size_t>(w) * h * 4);
            for (uint32_t y = 0; y < h; y++)
            {
               const uint32_t* in = reinterpret_cast<const uint32_t*>(base + y * stride);
               uint32_t* out = reinterpret_cast<uint32_t*>(&m->pixels[static_cast<size_t>(y) * w * 4]);
               for (uint32_t x = 0; x < w; x++)
               {
                  const uint32_t c = in[x];
                  out[x] = (c & 0xFF00FF00u) | ((c >> 16) & 0xFFu) | ((c & 0xFFu) << 16);
               }
            }
            CVPixelBufferUnlockBaseAddress(image, kCVPixelBufferLock_ReadOnly);
            unit->type = JSRT_MEDIA_VIDEO;
            unit->pts = vt;
            unit->rgba = m->pixels.data();
            unit->width = w;
            unit->height = h;
            unit->stride = w * 4;
         }
         Release(m->nextVideo);
         return 0;
      }
      CMBlockBufferRef block = CMSampleBufferGetDataBuffer(m->nextAudio);
      const size_t frames = static_cast<size_t>(CMSampleBufferGetNumSamples(m->nextAudio));
      unit->type = JSRT_MEDIA_NONE;
      if (block && frames)
      {
         m->samples.resize(frames * 2);
         if (CMBlockBufferCopyDataBytes(block, 0, std::min(frames * 2 * sizeof(float), CMBlockBufferGetDataLength(block)), m->samples.data()) == kCMBlockBufferNoErr)
         {
            unit->type = JSRT_MEDIA_AUDIO;
            unit->pts = at;
            unit->samples = m->samples.data();
            unit->frames = static_cast<uint32_t>(frames);
            unit->channels = 2;
            unit->sample_rate = 48000;
         }
      }
      Release(m->nextAudio);
      return 0;
   }
}

int Seek(void* media, double position)
{
   @autoreleasepool
   {
      return Start(static_cast<AppleMedia*>(media), position) ? 0 : -1;
   }
}

void Close(void* media)
{
   @autoreleasepool
   {
      auto* m = static_cast<AppleMedia*>(media);
      Release(m->nextVideo);
      Release(m->nextAudio);
      [m->reader cancelReading];
      delete m;
   }
}

const jsrt_media_api kApi = { nullptr, Open, Info, Read, Seek, Close };

}

const jsrt_media_api* AppleMediaApi()
{
   return &kApi;
}
