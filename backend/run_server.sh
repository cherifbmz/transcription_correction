#!/bin/bash
cd /home/claude/tts-dataset-builder/backend
exec ./venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000 >> /home/claude/backend.log 2>&1
