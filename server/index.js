import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import bodyParser from 'body-parser';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3001);
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const REALTIME_MODEL = process.env.REALTIME_MODEL || 'gpt-realtime';
const REALTIME_VOICE = process.env.REALTIME_VOICE || 'alloy';
const AUDIO_SAMPLE_RATE = Number(process.env.AUDIO_SAMPLE_RATE || 24000);
if (!OPENAI_API_KEY) { console.error('Missing OPENAI_API_KEY'); process.exit(1); }

const app = express();
app.use('/webrtc/sdp', bodyParser.text({ type: ['application/sdp', 'text/plain'] }));

const distDir = path.resolve(__dirname, '../client/dist');
app.use(express.static(distDir));

// (A) Log requests (temporary, helps us see what's being requested)
app.use((req, _res, next) => { console.log('[HTTP]', req.method, req.url); next(); });

// (B) Serve assets with long cache
app.use('/assets', express.static(path.join(distDir, 'assets'), {
  immutable: true,
  maxAge: '1y',
}));

// (C) Serve other static files (index.html, favicon, etc.)
app.use(express.static(distDir));

// (D) SPA fallback (must be last)
app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const sessions = new Map();
function getSession(id = 'default') {
  if (!sessions.has(id)) sessions.set(id, { receivers: new Set(), openaiWs: undefined, sender: undefined, mode: 'vad', srcLang: 'ar', tgtLang: 'en' });
  return sessions.get(id);
}
const buildInstructions = (src, tgt) => `You are a live interpreter. Translate any ${src} speech to natural ${tgt}, and output ONLY ${tgt} as speech audio.`;

function openRealtime(sessionId) {
  const sess = getSession(sessionId);
  if (sess.openaiWs && sess.openaiWs.readyState === WebSocket.OPEN) return sess.openaiWs;

  const rt = new WebSocket(`wss://api.openai.com/v1/realtime?model=${encodeURIComponent(REALTIME_MODEL)}`, {
    headers: { Authorization: `Bearer ${OPENAI_API_KEY}` }
  });

  rt.on('open', () => {
    rt.send(JSON.stringify({ type: 'session.update', session: {
      type: 'realtime', model: REALTIME_MODEL, output_modalities: ['audio'],
      instructions: buildInstructions(sess.srcLang, sess.tgtLang),
      audio: {
        input: {
          format: { type: 'audio/pcm', rate: AUDIO_SAMPLE_RATE },
          turn_detection: { type: 'server_vad' },
          transcription: { model: 'whisper-1', language: sess.srcLang }
        },
        output: { format: { type: 'audio/pcm', rate: AUDIO_SAMPLE_RATE }, voice: REALTIME_VOICE }
      }
    }}));
  });

  rt.on('message', (data) => {
    let evt; try { evt = JSON.parse(data.toString()); } catch { return; }
    const s = getSession(sessionId);

    // Audio deltas
    if (evt.type === 'response.output_audio.delta' || evt.type === 'response.audio.delta') {
      const payload = JSON.stringify({ type: 'audio', audio: evt.delta });
      for (const r of s.receivers) if (r.readyState === WebSocket.OPEN) r.send(payload);
    }

    // Output captions
    if (evt.type === 'response.output_audio_transcript.delta' || evt.type === 'response.audio_transcript.delta') {
      const payload = JSON.stringify({ type: 'caption', role: 'output', delta: evt.delta || '' });
      if (s.sender?.readyState === WebSocket.OPEN) s.sender.send(payload);
      for (const r of s.receivers) if (r.readyState === WebSocket.OPEN) r.send(payload);
    }
    if (evt.type === 'response.output_audio_transcript.done') {
      const done = JSON.stringify({ type: 'caption_done', role: 'output' });
      if (s.sender?.readyState === WebSocket.OPEN) s.sender.send(done);
      for (const r of s.receivers) if (r.readyState === WebSocket.OPEN) r.send(done);
    }

    // Input captions
    if (evt.type === 'conversation.item.input_audio_transcription.delta' || evt.type === 'conversation.item.input_audio_transcription.completed') {
      const delta = evt.delta || evt.transcript || '';
      const payload = JSON.stringify({ type: 'caption', role: 'input', delta });
      if (s.sender?.readyState === WebSocket.OPEN) s.sender.send(payload);
      for (const r of s.receivers) if (r.readyState === WebSocket.OPEN) r.send(payload);

      if (evt.type === 'conversation.item.input_audio_transcription.completed') {
        const done = JSON.stringify({ type: 'caption_done', role: 'input' });
        if (s.sender?.readyState === WebSocket.OPEN) s.sender.send(done);
        for (const r of s.receivers) if (r.readyState === WebSocket.OPEN) r.send(done);
      }
    }
  });

  rt.on('close', () => { const s = getSession(sessionId); if (s) s.openaiWs = undefined; });
  rt.on('error', (e) => console.error('Realtime WS error:', e.message));

  sess.openaiWs = rt; return rt;
}

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const path = url.pathname; const sessionId = url.searchParams.get('sessionId') || 'default';
  const sess = getSession(sessionId);

  if (path === '/ws/receiver') {
    sess.receivers.add(ws); ws.on('close', () => sess.receivers.delete(ws)); return;
  }

  if (path === '/ws/sender') {
    sess.sender = ws; const rt = openRealtime(sessionId);

    ws.on('message', (raw) => {
      let msg; try { msg = JSON.parse(raw.toString()); } catch { return; }
      if (!rt || rt.readyState !== WebSocket.OPEN) return;

      if (msg.type === 'audio') rt.send(JSON.stringify({ type: 'input_audio_buffer.append', audio: msg.audio }));
      if (msg.type === 'mode') {
        sess.mode = msg.mode; const turn = (msg.mode === 'ptt') ? null : { type: 'server_vad' };
        rt.send(JSON.stringify({ type: 'session.update', session: { audio: { input: { turn_detection: turn } } } }));
      }
      if (msg.type === 'ptt' && msg.state === 'on') rt.send(JSON.stringify({ type: 'input_audio_buffer.clear' }));
      if (msg.type === 'commit') { rt.send(JSON.stringify({ type: 'input_audio_buffer.commit' })); rt.send(JSON.stringify({ type: 'response.create' })); }
      if (msg.type === 'lang') {
        sess.srcLang = msg.src || 'ar'; sess.tgtLang = msg.tgt || 'en';
        rt.send(JSON.stringify({ type: 'session.update', session: {
          instructions: buildInstructions(sess.srcLang, sess.tgtLang),
          audio: { input: { transcription: { model: 'whisper-1', language: sess.srcLang } } }
        }}));
      }
    });

    ws.on('close', () => {
      if (sess.sender === ws) sess.sender = undefined;
      if (sess.receivers.size === 0 && sess.openaiWs) { try { sess.openaiWs.close(); } catch {} sess.openaiWs = undefined; }
    });
    return;
  }

  ws.close(1008, 'Unknown WS path');
});

app.post('/webrtc/sdp', async (req, res) => {
  try {
    const resp = await fetch(`https://api.openai.com/v1/realtime/calls?model=${encodeURIComponent(REALTIME_MODEL)}`, {
      method: 'POST', headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/sdp' }, body: req.body
    });
    const answer = await resp.text(); res.setHeader('Content-Type', 'application/sdp'); res.status(200).send(answer);
  } catch (err) { console.error('SDP error', err); res.status(500).send('SDP exchange failed'); }
});

server.listen(PORT, () => console.log(`Server: http://localhost:${PORT}`));