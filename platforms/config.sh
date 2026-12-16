#!/bin/bash

set -e

VPINBALL_SHA=0dd98debc7577cf7ea30c3172b9b0479f3b6596d
QUICKJS_SHA=d7215b0ad3fc2c562e8317fd9bca058fd4863804
STB_SHA=21866938dc8288aec83f31bb02e655a0d3847cd7
WGPU_VERSION=v29.0.1.1

if [ -z "${BUILD_TYPE}" ]; then
   BUILD_TYPE="Release"
fi

echo "Build type: ${BUILD_TYPE}"
echo ""
