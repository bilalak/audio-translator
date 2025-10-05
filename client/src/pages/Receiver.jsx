import React, { useEffect, useRef, useState } from 'react';
import { base64ToBytes, int16ToFloat32 } from '../utils/audio';
import { toSRT, toVTT, downloadText } from '../utils/subtitles';
const TARGET_RATE = 24000;
export default function Receiver(){
  const [status,setStatus]=useState('Disconnected');
  const [capIn,setCapIn]=useState(''); const [capOut,setCapOut]=useState('');
  const [srcL]=useState('AR'); const [tgtL]=useState('EN');
  const ws=useRef(null); const ac=useRef(null); const node=useRef(null); const t0=useRef(Date.now());
  const segsIn=useRef([]), segStartIn=useRef(null); const segsOut=useRef([]), segStartOut=useRef(null);
  async function initPlayer(){ const A=new (window.AudioContext||window.webkitAudioContext)({sampleRate:TARGET_RATE});
    ac.current=A; await A.audioWorklet.addModule(new URL('../audio/pcm-player.worklet.js', import.meta.url)); const n=new AudioWorkletNode(A,'pcm-player-processor'); n.connect(A.destination); node.current=n; }
  useEffect(()=>{ const w=new WebSocket(`${location.origin.replace(/^http/,'ws')}/ws/receiver`);
    w.onopen=async()=>{ setStatus('Connected'); if(!ac.current) await initPlayer(); if(ac.current.state==='suspended') await ac.current.resume(); t0.current=Date.now(); };
    w.onclose=()=>setStatus('Disconnected'); w.onerror=()=>setStatus('Error');
    w.onmessage=(ev)=>{ const m=JSON.parse(ev.data); const now=Date.now()-t0.current;
      if(m.type==='audio'){ const pcm=new Int16Array(base64ToBytes(m.audio).buffer); const f32=int16ToFloat32(pcm); node.current?.port.postMessage({type:'push',samples:f32}); }
      if(m.type==='caption'){
        if(m.role==='input'){ if(segStartIn.current==null) segStartIn.current=now; setCapIn(p=>p+m.delta); }
        if(m.role==='output'){ if(segStartOut.current==null) segStartOut.current=now; setCapOut(p=>p+m.delta); }
      }
      if(m.type==='caption_done'){
        if(m.role==='input'&&segStartIn.current!=null){ segsIn.current.push({startMs:segStartIn.current,endMs:now,text:capIn}); setCapIn(''); segStartIn.current=null; }
        if(m.role==='output'&&segStartOut.current!=null){ segsOut.current.push({startMs:segStartOut.current,endMs:now,text:capOut}); setCapOut(''); segStartOut.current=null; }
      }
    };
    ws.current=w; return ()=>{ ws.current?.close(); ac.current?.close(); };
  },[]);
  function exportSubs(which,fmt){ const arr=which==='in'?segsIn.current:segsOut.current; const text=fmt==='vtt'?toVTT(arr):toSRT(arr); downloadText(`subs-${which}-${fmt}.${fmt}`, text); }
  return (<div className="container"><h2>/receiver — Listen & See Subtitles</h2>
    <div className="card"><div className="status">WS: <span className="mono">{status}</span></div>
      <div className="card" style={{marginTop:12}}>
        <strong>Live Captions</strong>
        <div style={{marginTop:8}}>
          <div><em>You ({srcL}):</em> {capIn}</div>
          <div style={{marginTop:8}}><em>{tgtL} (Model):</em> {capOut}</div>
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
