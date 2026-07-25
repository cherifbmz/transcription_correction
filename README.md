# Final DataSet Preparation

This repository contains the verification web UI and helper script for dataset validation.

> The actual audio files and dataset CSV are not included in this GitHub repository.

## What belongs in this repo
- `verification_step.html` — verification frontend
- `verify_server.js` — Node.js server for review and audio playback
- `scripts/fill_durations.js` — helper to populate durations in the local cache
- `.gitignore` and `README.md`

## What stays local
Place your dataset files locally in the `audio1/` folder:
- `audio1/metadata_filtered.csv` or `audio1/metadata.csv`
- `audio1/wavs/` containing `.wav` audio files
- `audio1/verification_cache.json` will be created and updated locally

These files are ignored by Git and should not be pushed.

## Run the app
1. Make sure Node.js is installed.
2. Open a terminal in this repository.
3. Run:

```bash
node verify_server.js
```

4. Open the browser at:

```text
http://localhost:3000/
```

5. Select the dataset folder and verify the audio/text entries.

## How it works
- `verify_server.js` serves the web UI and loads dataset rows from the CSV file.
- The browser UI requests `/data` and shows the progress, done counter, and estimated time.
- When a row is marked done or edited, the state is saved to `audio1/verification_cache.json`.

## Notes
- Do not commit or push audio files or dataset CSV files.
- Keep `audio1/` as a local dataset folder only.
- If you need to refresh local state, you can delete `audio1/verification_cache.json` and restart.

## Helper script
If you want to prefill audio durations locally, run:

```bash
node scripts/fill_durations.js audio1
```

This updates `audio1/verification_cache.json` with `duration` metadata for each audio ID.



node scripts/fill_durations.js darija_ttoptimal502

node scripts/fill_durations.js "train-00001-of-00055 clean"
