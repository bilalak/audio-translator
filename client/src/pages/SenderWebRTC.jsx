import React, { useEffect, useRef, useState } from 'react';
import { toSRT, toVTT, downloadText } from '../utils/subtitles';
const LANGS=[{code:'ar',label:'Arabic'},{code:'en',label:'English'},{code:'fr',label:'French'},{code:'es',label:'Spanish'},{code:'de',label:'German'},{code:'zh',label:'Chinese'}];
export default function SenderWebRTC(){
  const pc=useRef(null), dc=useRef(null), track=useRef(null);
  const [status,setStatus]=useState('Disconnected'); const [mode,setMode]=useState('ptt'); const [src,setSrc]=useState('ar'); const [tgt,setTgt]=useState('en');
  const [capIn,setCapIn]=useState(''); const [capOut,setCapOut]=useState(''); const segsIn=useRef([]), segStartIn=useRef(null); const segsOut=useRef([]), segStartOut=useRef(null); const t0=useRef(Date.now());
  const instructions=(s,t)=>`You are a live interpreter. Translate ${s} speech into natural ${t} and respond only with spoken ${t}.`;
  async function connect(){
    const P=new RTCPeerConnection(); pc.current=P; const a=new Audio(); a.autoplay=true; P.ontrack=e=>{ a.srcObject=e.streams[0]; };
    const ms=await navigator.mediaDevices.getUserMedia({audio:true}); track.current=ms.getTracks()[0]; track.current.enabled=(mode!=='ptt'); P.addTrack(track.current, ms);
    const D=P.createDataChannel('oai-events'); dc.current=D;
    D.onopen=()=>{ setStatus('Connected'); t0.current=Date.now(); const turn=(mode==='ptt')?null:{type:'server_vad'};
      D.send(JSON.stringify({ type:'session.update', session:{ output_modalities:['audio'],
        audio:{ input:{ turn_detection: turn, transcription:{ model:'whisper-1', language: src } }, output:{ voice:'alloy' } },
        instructions: instructions(src,tgt) } })); };
    D.onmessage=(ev)=>{ try{ const m=JSON.parse(ev.data); const now=Date.now()-t0.current;
      if(m.type==='response.output_audio_transcript.delta'||m.type==='response.audio_transcript.delta'){ if(segStartOut.current==null) segStartOut.current=now; setCapOut(p=>p+(m.delta||'')); }
      if(m.type==='response.output_audio_transcript.done'){ if(segStartOut.current!=null){ segsOut.current.push({startMs:segStartOut.current,endMs:now,text:capOut}); setCapOut(''); segStartOut.current=null; } }
      if(m.type==='conversation.item.input_audio_transcription.delta'){ if(segStartIn.current==null) segStartIn.current=now; setCapIn(p=>p+(m.delta||'')); }
      if(m.type==='conversation.item.input_audio_transcription.completed'){ if(segStartIn.current!=null){ segsIn.current.push({startMs:segStartIn.current,endMs:now,text:capIn}); setCapIn(''); segStartIn.current=null; } }
    }catch{} };
    const offer=await P.createOffer(); await P.setLocalDescription(offer);
    const answer=await fetch('/webrtc/sdp',{method:'POST',headers:{'Content-Type':'application/sdp'},body:offer.sdp}).then(r=>r.text());
    await P.setRemoteDescription({type:'answer',sdp:answer});
  }
  function pttDown(){ if(mode!=='ptt'||!dc.current) return; if(track.current) track.current.enabled=true; dc.current.send(JSON.stringify({type:'input_audio_buffer.clear'})); setCapIn(''); segStartIn.current=null; }
  function pttUp(){ if(mode!=='ptt'||!dc.current) return; if(track.current) track.current.enabled=false; dc.current.send(JSON.stringify({type:'input_audio_buffer.commit'})); dc.current.send(JSON.stringify({type:'response.create'})); }
  function toggle(){ const m=(mode==='ptt')?'vad':'ptt'; setMode(m); if(!dc.current) return; const turn=(m==='ptt')?null:{type:'server_vad'};
    dc.current.send(JSON.stringify({ type:'session.update', session:{ audio:{ input:{ turn_detection: turn } } } })); if(track.current) track.current.enabled=(m!=='ptt'); }
  function change(kind,val){ if(kind==='src') setSrc(val); else setTgt(val);
    setTimeout(()=>{ if(!dc.current) return; dc.current.send(JSON.stringify({ type:'session.update', session:{
      instructions: instructions(kind==='src'?val:src, kind==='tgt'?val:tgt), audio:{ input:{ transcription:{ model:'whisper-1', language: (kind==='src'?val:src) } } } } }));
      setCapIn(''); setCapOut(''); segsIn.current=[]; segsOut.current=[]; segStartIn.current=segStartOut.current=null; t0.current=Date.now(); },0); }
  function exportSubs(which,fmt){ const arr=which==='in'?segsIn.current:segsOut.current; const text=fmt==='vtt'?toVTT(arr):toSRT(arr); downloadText(`subs-${which}-${fmt}.${fmt}`, text); }
  useEffect(()=>()=>{ try{ pc.current?.close(); }catch{} },[]);
  return (<div className="container"><h2>/sender-webrtc — Low-latency, PTT + Captions</h2>
    <div className="card">
      <div className="row"><button onClick={connect}>Connect</button>
        <button onClick={toggle}>Mode: {mode==='ptt'?'Push‑to‑talk':'Auto (VAD)'}</button>
        <div className="status">Peer: <span className="mono">{status}</span></div></div>
      <div className="row" style={{marginTop:12}}>
        <label>Source:&nbsp;<select value={src} onChange={e=>change('src',e.target.value)}>{LANGS.map(l=><option key={l.code} value={l.code}>{l.label}</option>)}</select></label>
        <label>Target:&nbsp;<select value={tgt} onChange={e=>change('tgt',e.target.value)}>{LANGS.map(l=><option key={l.code} value={l.code}>{l.label}</option>)}</select></label>
      </div>
      {mode==='ptt'&&(<div style={{marginTop:12}}><button onMouseDown={pttDown} onMouseUp={pttUp} onTouchStart={pttDown} onTouchEnd={pttUp}>🎙️ Hold to Talk</button></div>)}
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
