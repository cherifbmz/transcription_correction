#!/bin/bash
cd /home/claude/tts-dataset-builder/frontend
exec npm run dev -- --port 3000 >> /home/claude/frontend.log 2>&1
