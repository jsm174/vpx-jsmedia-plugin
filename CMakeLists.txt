cmake_minimum_required(VERSION 3.26)

set(PLATFORM "" CACHE STRING "Target platform: macos, linux, windows, windows-mingw, ios, ios-simulator or android")
set(ARCH "" CACHE STRING "Target architecture: arm64, x64, aarch64 or arm64-v8a")
if(NOT PLATFORM OR NOT ARCH)
	message(FATAL_ERROR "Configure with -DPLATFORM=<macos|linux|windows|windows-mingw|ios|ios-simulator|android> -DARCH=<arm64|x64|aarch64|arm64-v8a>")
endif()

if(PLATFORM STREQUAL "ios" OR PLATFORM STREQUAL "ios-simulator")
	set(CMAKE_SYSTEM_NAME iOS)
	if(PLATFORM STREQUAL "ios-simulator")
		set(CMAKE_OSX_SYSROOT iphonesimulator)
	endif()
	set(CMAKE_OSX_DEPLOYMENT_TARGET 18.0)
	set(CMAKE_OSX_ARCHITECTURES arm64)
elseif(PLATFORM STREQUAL "android")
	set(CMAKE_SYSTEM_NAME Android)
	set(CMAKE_SYSTEM_VERSION 33)
	set(CMAKE_ANDROID_ARCH_ABI arm64-v8a)
	set(CMAKE_ANDROID_STL_TYPE c++_static)
elseif(PLATFORM STREQUAL "macos")
	set(CMAKE_OSX_ARCHITECTURES arm64)
	set(CMAKE_OSX_DEPLOYMENT_TARGET 14.0)
endif()
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

file(READ plugin/JSMediaVersion.h version)
string(REGEX MATCH "JSMEDIA_PLUGIN_VERSION_MAJOR[ ]+([0-9]+)" _tmp ${version})
set(VERSION_MAJOR "${CMAKE_MATCH_1}")
string(REGEX MATCH "JSMEDIA_PLUGIN_VERSION_MINOR[ ]+([0-9]+)" _tmp ${version})
set(VERSION_MINOR "${CMAKE_MATCH_1}")
string(REGEX MATCH "JSMEDIA_PLUGIN_VERSION_PATCH[ ]+([0-9]+)" _tmp ${version})
set(VERSION_PATCH "${CMAKE_MATCH_1}")

project(vpx_jsmedia_plugin VERSION "${VERSION_MAJOR}.${VERSION_MINOR}.${VERSION_PATCH}" LANGUAGES C CXX)
if(APPLE)
	enable_language(OBJCXX)
endif()

if(CMAKE_BUILD_TYPE)
	set(EXTERNAL_BUILD_TYPE "${CMAKE_BUILD_TYPE}")
else()
	set(EXTERNAL_BUILD_TYPE "Release")
endif()
set(EXTERNAL_DIR "${CMAKE_SOURCE_DIR}/external/${PLATFORM}-${ARCH}/${EXTERNAL_BUILD_TYPE}")
set(WGPU_DIR "${EXTERNAL_DIR}/wgpu")
set(QUICKJS_DIR "${EXTERNAL_DIR}/quickjs/quickjs")
set(STB_DIR "${EXTERNAL_DIR}/stb/stb")
if(NOT EXISTS "${WGPU_DIR}/include/webgpu/webgpu.h" OR NOT EXISTS "${QUICKJS_DIR}/quickjs.h" OR NOT EXISTS "${STB_DIR}/stb_truetype.h")
	message(FATAL_ERROR "External dependencies not found, run platforms/${PLATFORM}-${ARCH}/external.sh first")
endif()

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_C_STANDARD 11)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
if(WIN32)
	add_compile_definitions(_USE_MATH_DEFINES NOMINMAX WIN32_LEAN_AND_MEAN)
endif()

set(GENERATED_DIR "${CMAKE_BINARY_DIR}/generated")
add_custom_command(
	OUTPUT "${GENERATED_DIR}/Prelude.h"
	COMMAND ${CMAKE_COMMAND} -DINPUT=${CMAKE_SOURCE_DIR}/src/prelude.js -DOUTPUT=${GENERATED_DIR}/Prelude.h -DNAME=kPrelude -P ${CMAKE_SOURCE_DIR}/cmake/Embed.cmake
	DEPENDS "${CMAKE_SOURCE_DIR}/src/prelude.js" "${CMAKE_SOURCE_DIR}/cmake/Embed.cmake")

add_library(quickjs OBJECT
	${QUICKJS_DIR}/dtoa.c
	${QUICKJS_DIR}/libregexp.c
	${QUICKJS_DIR}/libunicode.c
	${QUICKJS_DIR}/quickjs.c)
target_compile_definitions(quickjs PRIVATE _GNU_SOURCE QUICKJS_NG_BUILD)
target_include_directories(quickjs PUBLIC "${QUICKJS_DIR}")
if(MSVC)
	target_compile_options(quickjs PRIVATE /experimental:c11atomics /w)
else()
	target_compile_options(quickjs PRIVATE -w)
endif()

add_library(jsrt STATIC
	src/Audio.cpp
	src/Canvas2D.cpp
	src/Fonts.cpp
	src/Gpu.cpp
	src/Media.cpp
	src/Runtime.cpp
	"${GENERATED_DIR}/Prelude.h"
	$<TARGET_OBJECTS:quickjs>)
target_include_directories(jsrt
	PUBLIC "${CMAKE_SOURCE_DIR}/include"
	PRIVATE "${CMAKE_SOURCE_DIR}/src" "${GENERATED_DIR}" "${QUICKJS_DIR}" "${STB_DIR}" "${WGPU_DIR}/include")

if(MSVC)
	set(JSRT_LINK_LIBS "${WGPU_DIR}/lib/wgpu_native.lib")
else()
	set(JSRT_LINK_LIBS "${WGPU_DIR}/lib/libwgpu_native.a")
endif()
if(APPLE)
	list(APPEND JSRT_LINK_LIBS "-framework Metal" "-framework QuartzCore" "-framework Foundation" "-framework CoreGraphics" "-framework IOSurface")
	if(PLATFORM STREQUAL "macos")
		list(APPEND JSRT_LINK_LIBS "-framework AppKit")
	else()
		list(APPEND JSRT_LINK_LIBS "-framework UIKit")
	endif()
elseif(ANDROID)
	list(APPEND JSRT_LINK_LIBS android log dl m)
elseif(PLATFORM STREQUAL "linux")
	list(APPEND JSRT_LINK_LIBS dl pthread m)
elseif(WIN32)
	list(APPEND JSRT_LINK_LIBS d3dcompiler d3d12 dxgi opengl32 ws2_32 userenv bcrypt ntdll ole32 oleaut32 propsys runtimeobject user32 gdi32 shell32 advapi32 kernel32)
endif()
target_link_libraries(jsrt INTERFACE ${JSRT_LINK_LIBS})

if(APPLE)
	add_custom_command(TARGET jsrt POST_BUILD
		COMMAND libtool -static -o "${CMAKE_BINARY_DIR}/libjsrt_full.a" "$<TARGET_FILE:jsrt>" "${WGPU_DIR}/lib/libwgpu_native.a" 2> /dev/null
		VERBATIM)
endif()

set(JSRT_DESKTOP OFF)
if(PLATFORM STREQUAL "macos" OR PLATFORM STREQUAL "windows" OR PLATFORM STREQUAL "windows-mingw" OR PLATFORM STREQUAL "linux")
	set(JSRT_DESKTOP ON)
endif()
if(MINGW)
	set(JSRT_STATIC_RUNTIME -static-libgcc -static-libstdc++ -Wl,-Bstatic,--whole-archive -lwinpthread -Wl,--no-whole-archive,-Bdynamic)
endif()

if(JSRT_DESKTOP OR ANDROID)
	add_executable(jsrt_run tools/jsrt_run.cpp)
	target_include_directories(jsrt_run PRIVATE "${STB_DIR}" "${CMAKE_SOURCE_DIR}/tools")
	target_link_libraries(jsrt_run PRIVATE jsrt ${JSRT_STATIC_RUNTIME})
	if(APPLE)
		target_sources(jsrt_run PRIVATE tools/AppleMedia.mm)
		target_compile_options(jsrt_run PRIVATE $<$<COMPILE_LANGUAGE:OBJCXX>:-fobjc-arc>)
		target_link_libraries(jsrt_run PRIVATE "-framework AVFoundation" "-framework CoreMedia" "-framework CoreVideo")
	endif()
endif()

if(PLATFORM STREQUAL "ios" OR PLATFORM STREQUAL "ios-simulator")
	add_executable(JSMediaDemo MACOSX_BUNDLE apps/ios/main.mm tools/AppleMedia.mm)
	target_include_directories(JSMediaDemo PRIVATE "${CMAKE_SOURCE_DIR}/tools")
	set_target_properties(JSMediaDemo PROPERTIES
		MACOSX_BUNDLE_INFO_PLIST "${CMAKE_SOURCE_DIR}/apps/ios/Info.plist.in"
		MACOSX_BUNDLE_GUI_IDENTIFIER "org.vpinball.jsmediademo"
		XCODE_ATTRIBUTE_CODE_SIGNING_ALLOWED NO)
	if(JSMEDIA_DEVELOPMENT_TEAM)
		set_target_properties(JSMediaDemo PROPERTIES
			XCODE_ATTRIBUTE_CODE_SIGNING_ALLOWED YES
			XCODE_ATTRIBUTE_CODE_SIGN_STYLE Automatic
			XCODE_ATTRIBUTE_DEVELOPMENT_TEAM "${JSMEDIA_DEVELOPMENT_TEAM}"
			XCODE_ATTRIBUTE_PRODUCT_BUNDLE_IDENTIFIER "org.vpinball.jsmediademo")
	endif()
	target_link_libraries(JSMediaDemo PRIVATE jsrt "-framework AVFoundation" "-framework CoreMedia" "-framework CoreVideo" "-framework AudioToolbox")
	target_compile_options(JSMediaDemo PRIVATE -fobjc-arc)
	set(JSMEDIA_DEMO_CONTENT "${CMAKE_SOURCE_DIR}/out/content" CACHE PATH "Folder copied into the demo app as its content")
	if(EXISTS "${JSMEDIA_DEMO_CONTENT}")
		add_custom_target(JSMediaDemoContent ALL
			COMMAND rsync -a --safe-links --delete "${JSMEDIA_DEMO_CONTENT}/" "$<TARGET_BUNDLE_DIR:JSMediaDemo>/content/"
			DEPENDS JSMediaDemo)
	endif()
endif()

set(JSMEDIA_PLUGIN_SOURCES
	plugin/Audio.cpp
	plugin/Controller.cpp
	plugin/Displays.cpp
	plugin/JSMediaPlugin.cpp
	plugin/MediaBridge.cpp)
if(JSRT_DESKTOP)
	add_library(JSMediaPlugin MODULE ${JSMEDIA_PLUGIN_SOURCES})
	set_target_properties(JSMediaPlugin PROPERTIES PREFIX "" OUTPUT_NAME "plugin-jsmedia")
	if(APPLE)
		set_target_properties(JSMediaPlugin PROPERTIES SUFFIX ".dylib")
	endif()
	target_link_libraries(JSMediaPlugin PRIVATE ${JSRT_STATIC_RUNTIME})
else()
	add_library(JSMediaPlugin STATIC ${JSMEDIA_PLUGIN_SOURCES})
endif()
target_include_directories(JSMediaPlugin PRIVATE "${CMAKE_SOURCE_DIR}/plugin" "${CMAKE_SOURCE_DIR}/third-party/include")
target_link_libraries(JSMediaPlugin PRIVATE jsrt)
set(JSMEDIA_STAGE_DIR "${CMAKE_BINARY_DIR}/jsmedia")
if(JSRT_DESKTOP)
	add_custom_command(TARGET JSMediaPlugin POST_BUILD
		COMMAND ${CMAKE_COMMAND} -E make_directory "${JSMEDIA_STAGE_DIR}"
		COMMAND ${CMAKE_COMMAND} -E copy "$<TARGET_FILE:JSMediaPlugin>" "${CMAKE_SOURCE_DIR}/plugin/plugin.cfg" "${JSMEDIA_STAGE_DIR}/")
elseif(APPLE)
	add_custom_command(TARGET JSMediaPlugin POST_BUILD
		COMMAND ${CMAKE_COMMAND} -E make_directory "${JSMEDIA_STAGE_DIR}"
		COMMAND ${CMAKE_COMMAND} -E copy "$<TARGET_FILE:JSMediaPlugin>" "${CMAKE_BINARY_DIR}/libjsrt_full.a" "${JSMEDIA_STAGE_DIR}/")
else()
	add_custom_command(TARGET JSMediaPlugin POST_BUILD
		COMMAND ${CMAKE_COMMAND} -E make_directory "${JSMEDIA_STAGE_DIR}"
		COMMAND ${CMAKE_COMMAND} -E copy "$<TARGET_FILE:JSMediaPlugin>" "$<TARGET_FILE:jsrt>" "${WGPU_DIR}/lib/libwgpu_native.a" "${JSMEDIA_STAGE_DIR}/")
endif()
