#!/bin/sh
set -eu
if [ "$#" -ne 1 ]; then
  echo "Usage: npm run soundtrack -- /path/to/your/Pipe-Dream.webm" >&2
  exit 1
fi
mkdir -p public
ffmpeg -nostdin -hide_banner -loglevel error -y -i "$1" -map 0:a:0 -vn -c:a aac -b:a 224k -ar 48000 -movflags +faststart public/performance.m4a
