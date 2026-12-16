// license:GPLv3+

#include "jsrt.h"
#ifdef __APPLE__
#include "AppleMedia.h"
#endif

#define STB_IMAGE_WRITE_IMPLEMENTATION
#include "stb_image_write.h"

#include <algorithm>
#include <cmath>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <atomic>
#include <map>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace
{

void Log(void*, int level, const char* message)
{
   static const char* const names[] = { "debug", "info", "warn", "error" };
   fprintf(level >= JSRT_LOG_WARN ? stderr : stdout, "[%s] %s\n", names[std::clamp(level, 0, 3)], message);
}

void Usage()
{
   fprintf(stderr,
      "usage: jsrt_run --root DIR --script FILE [--size WxH] [--frames N] [--fps N] [--font TTF]\n"
      "                [--screen NAME:WxH]... [--shot FRAME:[SCREEN=]PATH]... [--post FRAME:MESSAGE]...\n"
      "                [--key FRAME:KEY]... [--realtime] [--pump] [--wav PATH]\n");
}

bool SavePng(jsrt* rt, const std::string& spec)
{
   const size_t eq = spec.find('=');
   const std::string screen = eq == std::string::npos ? std::string() : spec.substr(0, eq);
   const std::string path = eq == std::string::npos ? spec : spec.substr(eq + 1);
   const uint8_t* px;
   uint32_t w, h, stride;
   if (!jsrt_screen_frame(rt, screen.c_str(), &px, &w, &h, &stride))
      return false;
   std::vector<uint8_t> out(static_cast<size_t>(w) * h * 4);
   for (uint32_t y = 0; y < h; y++)
   {
      const uint8_t* in = px + static_cast<size_t>(y) * stride;
      uint8_t* o = &out[static_cast<size_t>(y) * w * 4];
      for (uint32_t x = 0; x < w; x++)
      {
         for (int c = 0; c < 3; c++)
            o[x * 4 + c] = in[x * 4 + c];
         o[x * 4 + 3] = 255;
      }
   }
   return stbi_write_png(path.c_str(), static_cast<int>(w), static_cast<int>(h), 4, out.data(), static_cast<int>(w * 4)) != 0;
}

}

int main(int argc, char** argv)
{
   std::string root, script, font, wav;
   uint32_t width = 1280, height = 720;
   int frames = 120;
   double fps = 60;
   bool realtime = false;
   bool pumped = false;
   std::multimap<int, std::string> shots, posts, keys;
   std::vector<std::string> screenNames;
   std::vector<jsrt_screen> screens;
   for (int i = 1; i < argc; i++)
   {
      const std::string a = argv[i];
      auto next = [&]() -> std::string {
         if (i + 1 >= argc)
         {
            Usage();
            exit(2);
         }
         return argv[++i];
      };
      auto split = [&](std::multimap<int, std::string>& m) {
         const std::string v = next();
         const size_t c = v.find(':');
         m.emplace(atoi(v.substr(0, c).c_str()), c == std::string::npos ? std::string() : v.substr(c + 1));
      };
      if (a == "--root") root = next();
      else if (a == "--script") script = next();
      else if (a == "--font") font = next();
      else if (a == "--size") sscanf(next().c_str(), "%ux%u", &width, &height);
      else if (a == "--frames") frames = atoi(next().c_str());
      else if (a == "--fps") fps = atof(next().c_str());
      else if (a == "--shot") split(shots);
      else if (a == "--screen")
      {
         const std::string v = next();
         const size_t c = v.rfind(':');
         jsrt_screen sc {};
         if (c == std::string::npos || sscanf(v.c_str() + c + 1, "%ux%u", &sc.width, &sc.height) != 2)
         {
            Usage();
            return 2;
         }
         screenNames.push_back(v.substr(0, c));
         screens.push_back(sc);
      }
      else if (a == "--post") split(posts);
      else if (a == "--key") split(keys);
      else if (a == "--realtime") realtime = true;
      else if (a == "--pump") pumped = realtime = true;
      else if (a == "--wav") wav = next();
      else
      {
         Usage();
         return 2;
      }
   }
   if (script.empty())
   {
      Usage();
      return 2;
   }
   jsrt_config cfg {};
   cfg.asset_root = root.empty() ? nullptr : root.c_str();
   cfg.default_font = font.empty() ? nullptr : font.c_str();
   cfg.width = width;
   cfg.height = height;
   cfg.log = Log;
#ifdef __APPLE__
   cfg.media = AppleMediaApi();
#endif
   cfg.audio_rate = 48000;
   auto t0 = std::chrono::steady_clock::now();
   jsrt* rt = jsrt_create(&cfg);
   for (size_t i = 0; i < screens.size(); i++)
      screens[i].name = screenNames[i].c_str();
   if (!screens.empty())
      jsrt_set_screens(rt, screens.data(), static_cast<uint32_t>(screens.size()));
   if (jsrt_eval_file(rt, script.c_str()) != 0)
   {
      jsrt_destroy(rt);
      return 1;
   }
   auto t1 = std::chrono::steady_clock::now();
   printf("[run] startup %.1f ms\n", std::chrono::duration<double, std::milli>(t1 - t0).count());
   std::vector<double> tickMs;
   std::vector<float> pcm;
   double audioDue = 0;
   int newFrames = 0;
   const double dt = 1000.0 / fps;
   std::mutex pcmMutex;
   std::atomic<bool> pumpStop { false };
   uint64_t shortFrames = 0, shortReads = 0;
   std::thread pump;
   if (pumped)
      pump = std::thread([&] {
         const auto start = std::chrono::steady_clock::now();
         int64_t produced = 0;
         std::vector<float> chunk;
         while (!pumpStop)
         {
            const int64_t due = static_cast<int64_t>(std::chrono::duration<double>(std::chrono::steady_clock::now() - start).count() * 48000) - produced;
            if (due > 0)
            {
               chunk.assign(static_cast<size_t>(due) * 2, 0.f);
               const uint32_t got = jsrt_audio_read(rt, chunk.data(), static_cast<uint32_t>(due));
               if (got < due)
               {
                  shortFrames += due - got;
                  shortReads++;
               }
               produced += due;
               if (!wav.empty())
               {
                  std::lock_guard lock(pcmMutex);
                  pcm.insert(pcm.end(), chunk.begin(), chunk.end());
               }
            }
            std::this_thread::sleep_for(std::chrono::milliseconds(5));
         }
      });
   for (int f = 0; f < frames; f++)
   {
      for (auto [it, end] = posts.equal_range(f); it != end; ++it)
         jsrt_post_message(rt, it->second.c_str());
      for (auto [it, end] = keys.equal_range(f); it != end; ++it)
      {
         jsrt_dispatch_key(rt, "keydown", it->second.c_str(), it->second.c_str());
         jsrt_dispatch_key(rt, "keyup", it->second.c_str(), it->second.c_str());
      }
      const auto s = std::chrono::steady_clock::now();
      newFrames += jsrt_tick(rt, f * dt);
      const auto e = std::chrono::steady_clock::now();
      if (!pumped)
      {
         audioDue += 48000.0 / fps;
         const uint32_t want = static_cast<uint32_t>(audioDue);
         audioDue -= want;
         std::vector<float> chunk(static_cast<size_t>(want) * 2);
         jsrt_audio_read(rt, chunk.data(), want);
         if (!wav.empty())
            pcm.insert(pcm.end(), chunk.begin(), chunk.end());
      }
      tickMs.push_back(std::chrono::duration<double, std::milli>(e - s).count());
      while (const char* m = jsrt_poll_message(rt))
         printf("[message] %s\n", m);
      auto shotRange = shots.equal_range(f);
      if (shotRange.first != shotRange.second)
      {
         for (int k = 0; k < 4; k++)
            jsrt_tick(rt, f * dt);
         for (auto it = shotRange.first; it != shotRange.second; ++it)
            printf("[shot] frame %d -> %s %s\n", f, it->second.c_str(), SavePng(rt, it->second) ? "ok" : "FAILED");
      }
      if (realtime)
      {
         const double spent = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - s).count();
         if (spent < dt)
            std::this_thread::sleep_for(std::chrono::duration<double, std::milli>(dt - spent));
      }
   }
   if (pumped)
   {
      pumpStop = true;
      pump.join();
      printf("[audio] %llu short reads, %llu frames of silence inserted\n", static_cast<unsigned long long>(shortReads), static_cast<unsigned long long>(shortFrames));
   }
   if (!tickMs.empty())
   {
      std::vector<double> sorted(tickMs.begin() + std::min<size_t>(tickMs.size() / 4, 30), tickMs.end());
      if (sorted.empty())
         sorted = tickMs;
      std::sort(sorted.begin(), sorted.end());
      double sum = 0;
      for (double v : sorted)
         sum += v;
      printf("[run] %d ticks, %d frames read back, tick avg %.2f ms, p50 %.2f ms, p95 %.2f ms, max %.2f ms (after warmup)\n", frames, newFrames, sum / sorted.size(),
         sorted[sorted.size() / 2], sorted[sorted.size() * 95 / 100], sorted.back());
   }
   if (!wav.empty())
   {
      FILE* f = fopen(wav.c_str(), "wb");
      if (f)
      {
         std::vector<int16_t> s16(pcm.size());
         double peak = 0;
         for (size_t i = 0; i < pcm.size(); i++)
         {
            s16[i] = static_cast<int16_t>(std::clamp(pcm[i], -1.f, 1.f) * 32767.f);
            peak = std::max(peak, static_cast<double>(std::fabs(pcm[i])));
         }
         const uint32_t dataSize = static_cast<uint32_t>(s16.size() * 2);
         const uint32_t header[] = { 0x46464952, 36 + dataSize, 0x45564157, 0x20746d66, 16, 0x00020001, 48000, 48000 * 4, 0x00100004, 0x61746164, dataSize };
         fwrite(header, sizeof(header), 1, f);
         fwrite(s16.data(), 2, s16.size(), f);
         fclose(f);
         printf("[run] wrote %s, %.1f s, peak %.3f\n", wav.c_str(), pcm.size() / 2 / 48000.0, peak);
      }
   }
   jsrt_destroy(rt);
   return 0;
}
