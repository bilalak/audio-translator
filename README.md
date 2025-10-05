# Realtime Voice Translator (configurable)

Full‑stack **React + Node** app using the **OpenAI Realtime API**.

**Features**
- Sender (WS): mic capture with Auto VAD or Push‑to‑talk (manual commit)
- Receiver (WS): translated audio + live captions
- Sender (WebRTC): low‑latency, PTT + captions
- Live captions (input + output) and SRT/VTT export
- Language selection (source transcription + target translation)
- Dockerfile (multi-stage)

## Quick start (local)

cd client && npm i && npm run build
cd ../server && cp .env.example .env  # set OPENAI_API_KEY
npm i && npm start
