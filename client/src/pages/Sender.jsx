import React, { useEffect, useRef, useState } from 'react';
import { bytesToBase64, floatTo16BitPCM, resampleFloat32 } from '../utils/audio';
import { toSRT, toVTT, downloadText } from '../utils/subtitles';

const TARGET_RATE = 24000;
const LANGS = [
  { code: 'ar', label: 'Arabic' },
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'French' },
  { code: 'es', label: 'Spanish' },
  { code: 'de', label: 'German' },
  { code: 'zh', label: 'Chinese' }
];

export default function Sender() {
  const [status, setStatus] = useState('Disconnected');
  const [mode, setMode] = useState('vad'); // 'vad' or 'ptt'
  const [pttPressed, setPttPressed] = useState(false);

  const [srcLang, setSrcLang] = useState('ar');
  const [tgtLang, setTgtLang] = useState('en');

  const [capIn, setCapIn] = useState('');
  const [capOut, setCapOut] = useState('');

  const segsIn = useRef([]); const segStartIn = useRef(null);
  const segsOut = useRef([]); const segStartOut = useRef(null);
  const t0Ref = useRef(Date.now());

  const wsRef = useRef(null);
  const audioCtxRef = useRef(null);
  const workletRef = useRef(null);
  const streamRef = useRef(null);
  const fromRateRef = useRef(48000);

  useEffect(() => () => cleanup(), []);

  function ensureWS() {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;

    const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/ws/sender`);
    wsRef.current = ws;

    ws.onopen = () => {
      setStatus('Connected');
      // tell server our current mode and language pair
      ws.send(JSON.stringify({ type: 'mode', mode }));
      ws.send(JSON.stringify({ type: 'lang', src: srcLang, tgt: tgtLang }));
      t0Ref.current = Date.now();
    };

    ws.onclose = () => setStatus('Disconnected');
    ws.onerror = () => setStatus('Error');

    ws.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      const now = Date.now() - t0Ref.current;

      if (m.type === 'caption') {
        if (m.role === 'input') {
          if (segStartIn.current == null) segStartIn.current = now;
          setCapIn((p) => p + (m.delta || ''));
        }
        if (m.role === 'output') {
          if (segStartOut.current == null) segStartOut.current = now;
          setCapOut((p) => p + (m.delta || ''));
        }
      }

      if (m.type === 'caption_done') {
        if (m.role === 'input' && segStartIn.current != null) {
          segsIn.current.push({ startMs: segStartIn.current, endMs: now, text: capIn });
          setCapIn(''); segStartIn.current = null;
        }
        if (m.role === 'output' && segStartOut.current != null) {
          segsOut.current.push({ startMs: segStartOut.current, endMs: now, text: capOut });
          setCapOut(''); segStartOut.current = null;
        }
      }
    };
  }

  async function initAudio() {
    // Request mic; disable EC/NS/AGC to avoid suppressed frames for realtime use
    const ms = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        sampleRate: 48000,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      }
    });
    streamRef.current = ms;

    const ac = new (window.AudioContext || window.webkitAudioContext)();
    audioCtxRef.current = ac;
    fromRateRef.current = ac.sampleRate;

    // IMPORTANT: load worklet from a runtime URL (public/worklets or Vite URL)
    await ac.audioWorklet.addModule('/worklets/mic-capture.worklet.js');

    // Analyzer-type node: 1 input, 0 outputs
    const node = new AudioWorkletNode(ac, 'mic-capture-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: 'explicit',
      channelInterpretation: 'speakers'
    });
    node.port.onmessage = onMicFrame;

    const src = ac.createMediaStreamSource(ms);
    try { src.channelCount = 1; } catch {}
    src.connect(node); // must be in the graph to process
    workletRef.current = node;

    if (ac.state === 'suspended') await ac.resume();
  }

  function onMicFrame(e) {
    // In PTT, only send while holding the button
    if (mode === 'ptt' && !pttPressed) return;

    const fromRate = fromRateRef.current || 48000;
    const resampled = resampleFloat32(e.data, fromRate, TARGET_RATE);
    const int16 = floatTo16BitPCM(resampled);
    const b64 = bytesToBase64(new Uint8Array(int16.buffer));

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'audio', audio: b64 }));
    }
  }

  async function start() {
    ensureWS();
    if (!audioCtxRef.current) await initAudio();
  }

  function cleanup() {
    try { wsRef.current?.close(); } catch {}
    try { audioCtxRef.current?.close(); } catch {}
    try { streamRef.current?.getTracks().forEach(t => t.stop()); } catch {}
  }

  function toggleMode() {
    const m = mode === 'vad' ? 'ptt' : 'vad';
    setMode(m);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'mode', mode: m }));
    }
  }

  function pttDown() {
    if (mode !== 'ptt') return;
    setPttPressed(true);
    setCapIn('');
    segStartIn.current = null;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'ptt', state: 'on' }));
    }
  }

  function pttUp() {
    if (mode !== 'ptt') return;
    setPttPressed(false);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      // commit current audio and request a response
      wsRef.current.send(JSON.stringify({ type: 'commit' }));
    }
  }

  function changeLang(kind, value) {
    if (kind === 'src') setSrcLang(value); else setTgtLang(value);

    // send to server and reset local timelines
    setTimeout(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'lang',
          src: (kind === 'src') ? value : srcLang,
          tgt: (kind === 'tgt') ? value : tgtLang
        }));
      }
      setCapIn(''); setCapOut('');
      segsIn.current = []; segsOut.current = [];
      segStartIn.current = segStartOut.current = null;
      t0Ref.current = Date.now();
    }, 0);
  }

  function exportSubs(which, fmt) {
    const arr = which === 'in' ? segsIn.current : segsOut.current;
    const text = fmt === 'vtt' ? toVTT(arr) : toSRT(arr);
    downloadText(`subs-${which}-${fmt}.${fmt}`, text);
  }

  return (
    <div className="container">
      <h2>/sender — Mic → Realtime</h2>

      <div className="card">
        <div className="row">
          <button onClick={start}>Connect</button>
          <button onClick={toggleMode}>
            Mode: {mode === 'vad' ? 'Auto (VAD)' : 'Push‑to‑talk'}
          </button>
          <div className="status">WS: <span className="mono">{status}</span></div>
        </div>

        <div className="row" style={{ marginTop: 12 }}>
          <label>Source:&nbsp;
            <select value={srcLang} onChange={(e) => changeLang('src', e.target.value)}>
              {LANGS.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
            </select>
          </label>
          <label>Target:&nbsp;
            <select value={tgtLang} onChange={(e) => changeLang('tgt', e.target.value)}>
              {LANGS.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
            </select>
          </label>
        </div>

        {mode === 'ptt' && (
          <div style={{ marginTop: 12 }}>
            <button
              onMouseDown={pttDown}
              onMouseUp={pttUp}
              onTouchStart={pttDown}
              onTouchEnd={pttUp}
            >
              🎙️ Hold to Talk
            </button>
          </div>
        )}

        <div className="card" style={{ marginTop: 12 }}>
          <strong>Live Captions</strong>
          <div style={{ marginTop: 8 }}>
            <div><em>You ({srcLang.toUpperCase()}):</em> {capIn}</div>
            <div style={{ marginTop: 8 }}>
              <em>{tgtLang.toUpperCase()} (Model):</em> {capOut}
            </div>
          </div>

          <div className="row" style={{ marginTop: 12 }}>
            <button onClick={() => exportSubs('in', 'vtt')}>Download Input (VTT)</button>
            <button onClick={() => exportSubs('in', 'srt')}>Download Input (SRT)</button>
            <button onClick={() => exportSubs('out', 'vtt')}>Download Output (VTT)</button>
            <button onClick={() => exportSubs('out', 'srt')}>Download Output (SRT)</button>
          </div>
        </div>
      </div>
    </div>
  );
}