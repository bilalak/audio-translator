import React, { useEffect, useRef, useState } from 'react';
import { base64ToBytes, int16ToFloat32 } from '../utils/audio';
import { toSRT, toVTT, downloadText } from '../utils/subtitles';

const TARGET_RATE = 24000;

export default function Receiver() {
  const [status, setStatus] = useState('Disconnected');
  const [capIn, setCapIn] = useState('');
  const [capOut, setCapOut] = useState('');
  const [started, setStarted] = useState(false);
  const [srcLangLabel] = useState('AR');
  const [tgtLangLabel] = useState('EN');

  const wsRef = useRef(null);
  const acRef = useRef(null);
  const nodeRef = useRef(null);

  const t0Ref = useRef(Date.now());
  const segsIn = useRef([]); const segStartIn = useRef(null);
  const segsOut = useRef([]); const segStartOut = useRef(null);

  async function initPlayer() {
    const ac = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: TARGET_RATE });
    acRef.current = ac;

    await ac.audioWorklet.addModule('/worklets/pcm-player.worklet.js');

    const node = new AudioWorkletNode(ac, 'pcm-player-processor');
    node.connect(ac.destination);
    nodeRef.current = node;

    if (ac.state === 'suspended') await ac.resume();
  }

  function handleStart() {
    if (started) return;
    setStarted(true);

    initPlayer().then(() => {
      const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/ws/receiver`);
      wsRef.current = ws;

      ws.onopen = async () => {
        setStatus('Connected');
        if (acRef.current?.state === 'suspended') await acRef.current.resume();
        t0Ref.current = Date.now();
      };

      ws.onclose = () => setStatus('Disconnected');
      ws.onerror = () => setStatus('Error');

      ws.onmessage = (ev) => {
        let m;
        try { m = JSON.parse(ev.data); } catch { return; }
        const now = Date.now() - t0Ref.current;

        if (m.type === 'audio' && m.audio) {
          const pcm = new Int16Array(base64ToBytes(m.audio).buffer);
          const f32 = int16ToFloat32(pcm);
          nodeRef.current?.port.postMessage({ type: 'push', samples: f32 });
        }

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
    });
  }

  useEffect(() => {
    return () => {
      try { wsRef.current?.close(); } catch {}
      try { acRef.current?.close(); } catch {}
    };
  }, []);

  function exportSubs(which, fmt) {
    const arr = which === 'in' ? segsIn.current : segsOut.current;
    const text = fmt === 'vtt' ? toVTT(arr) : toSRT(arr);
    downloadText(`subs-${which}-${fmt}.${fmt}`, text);
  }

  return (
    <div className="container">
      <h2>/receiver — Listen & See Subtitles</h2>

      {!started && (
        <button onClick={handleStart}>Start Listening</button>
      )}

      <div className="card">
        <div className="status">WS: <span className="mono">{status}</span></div>

        <div className="card" style={{ marginTop: 12 }}>
          <strong>Live Captions</strong>
          <div style={{ marginTop: 8 }}>
            <div><em>You ({srcLangLabel}):</em> {capIn}</div>
            <div style={{ marginTop: 8 }}><em>{tgtLangLabel} (Model):</em> {capOut}</div>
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