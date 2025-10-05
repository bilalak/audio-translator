import React, { useEffect, useRef, useState } from 'react';
import { bytesToBase64, floatTo16BitPCM, resampleFloat32 } from '../utils/audio';
import { toSRT, toVTT, downloadText } from '../utils/subtitles';
const TARGET_RATE = 24000;
const LANGS=[{code:'ar',label:'Arabic'},{code:'en',label:'English'},{code:'fr',label:'French'},{code:'es',label:'Spanish'},{code:'de',label:'German'},{code:'zh',label:'Chinese'}];
export default function Sender(){
  const [status,setStatus]=useState('Disconnected');
  const [mode,setMode]=useState('vad'); const [ptt,setPTT]=useState(false);
  const [src,setSrc]=useState('ar'); const [tgt,setTgt]=useState('en');
  const [capIn,setCapIn]=useState(''); const [capOut,setCapOut]=useState('');
  const segsIn=useRef([]), segStartIn=useRef(null); const segsOut=useRef([]), segStartOut=useRef(null); const t0=useRef(Date.now());
  const ws=useRef(null); const ac=useRef(null); const stream=useRef(null); const fromRate=useRef(48000);
  useEffect(()=>()=>cleanup(),[]);
  function ensureWS(){ if(ws.current&&ws.current.readyState===WebSocket.OPEN) return; const w=new WebSocket(`${location.origin.replace(/^http/,'ws')}/ws/sender`); ws.current=w;
    w.onopen=()=>{ setStatus('Connected'); w.send(JSON.stringify({type:'mode',mode})); w.send(JSON.stringify({type:'lang',src,tgt})); t0.current=Date.now(); };
    w.onclose=()=>setStatus('Disconnected'); w.onerror=()=>setStatus('Error');
    w.onmessage=(ev)=>{ const m=JSON.parse(ev.data); const now=Date.now()-t0.current;
      if(m.type==='caption'){
        if(m.role==='input'){ if(segStartIn.current==null) segStartIn.current=now; setCapIn(p=>p+m.delta); }
        if(m.role==='output'){ if(segStartOut.current==null) segStartOut.current=now; setCapOut(p=>p+m.delta); }
      }
      if(m.type==='caption_done'){
        if(m.role==='input'&&segStartIn.current!=null){ segsIn.current.push({startMs:segStartIn.current,endMs:now,text:capIn}); setCapIn(''); segStartIn.current=null; }
        if(m.role==='output'&&segStartOut.current!=null){ segsOut.current.push({startMs:segStartOut.current,endMs:now,text:capOut}); setCapOut(''); segStartOut.current=null; }
      }
    };
  }
  async function initAudio(){ const ms=await navigator.mediaDevices.getUserMedia({audio:true}); stream.current=ms;
    const A=new (window.AudioContext||window.webkitAudioContext)(); ac.current=A; fromRate.current=A.sampleRate;
    await A.audioWorklet.addModule(new URL('../audio/mic-capture.worklet.js', import.meta.url)); const n=new AudioWorkletNode(A,'mic-capture-processor');
    n.port.onmessage=(e)=>{ if(mode==='ptt'&&!ptt) return; const rs=resampleFloat32(e.data, fromRate.current||48000, TARGET_RATE);
      const int16=floatTo16BitPCM(rs); ws.current?.send(JSON.stringify({type:'audio',audio:bytesToBase64(new Uint8Array(int16.buffer))})); };
    const srcNode=A.createMediaStreamSource(ms); srcNode.connect(n); A.destination.disconnect();
  }
  async function start(){ ensureWS(); if(!ac.current) await initAudio(); }
  function cleanup(){ try{ws.current?.close();}catch{} try{ac.current?.close();}catch{} try{stream.current?.getTracks().forEach(t=>t.stop());}catch{} }
  function toggleMode(){ const m=mode==='vad'?'ptt':'vad'; setMode(m); ws.current?.send(JSON.stringify({type:'mode',mode:m})); }
  function down(){ if(mode!=='ptt') return; setPTT(true); setCapIn(''); segStartIn.current=null; ws.current?.send(JSON.stringify({type:'ptt',state:'on'})); }
  function up(){ if(mode!=='ptt') return; setPTT(false); ws.current?.send(JSON.stringify({type:'commit'})); }
  function change(kind,val){ if(kind==='src') setSrc(val); else setTgt(val);
    setTimeout(()=>{ ws.current?.send(JSON.stringify({type:'lang',src:kind==='src'?val:src,tgt:kind==='tgt'?val:tgt}));
      setCapIn(''); setCapOut(''); segsIn.current=[]; segsOut.current=[]; segStartIn.current=segStartOut.current=null; t0.current=Date.now(); },0); }
  function exportSubs(which,fmt){ const arr=which==='in'?segsIn.current:segsOut.current; const text=fmt==='vtt'?toVTT(arr):toSRT(arr); downloadText(`subs-${which}-${fmt}.${fmt}`, text); }
  return (<div className="container"><h2>/sender — Mic → GPT Realtime</h2>
    <div className="card">
      <div className="row"><button onClick={start}>Connect</button>
        <button onClick={toggleMode}>Mode: {mode==='vad'?'Auto (VAD)':'Push‑to‑talk'}</button>
        <div className="status">WS: <span className="mono">{status}</span></div></div>
      <div className="row" style={{marginTop:12}}>
        <label>Source:&nbsp;<select value={src} onChange={e=>change('src',e.target.value)}>{LANGS.map(l=><option key={l.code} value={l.code}>{l.label}</option>)}</select></label>
        <label>Target:&nbsp;<select value={tgt} onChange={e=>change('tgt',e.target.value)}>{LANGS.map(l=><option key={l.code} value={l.code}>{l.label}</option>)}</select></label>
      </div>
      {mode==='ptt'&&(<div style={{marginTop:12}}>
        <button onMouseDown={down} onMouseUp={up} onTouchStart={down} onTouchEnd={up}>🎙️ Hold to Talk</button></div>)}
      <div className="card" style={{marginTop:12}}>
        <strong>Live Captions</strong>
        <div style={{marginTop:8}}>
          <div><em>You ({src.toUpperCase()}):</em> {capIn}</div>
          <div style={{marginTop:8}}><em>{tgt.toUpperCase()} (Model):</em> {capOut}</div>
        </div>
        <div className="row" style={{marginTop:12}}>
          <button onClick={()=>exportSubs('in','vtt')}>Download Input (VTT)</button>
          <button onClick={()=>exportSubs('in','srt')}>Download Input (SRT)</button>
          <button onClick={()=>exportSubs('out','vtt')}>Download Output (VTT)</button>
          <button onClick={()=>exportSubs('out','srt')}>Download Output (SRT)</button>
        </div>
      </div>
    </div></div>);
}
