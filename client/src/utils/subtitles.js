export function hhmmssmmm(ms){
    ms = Math.max(0, Math.round(ms));
    const h = Math.floor(ms/3600000);
    const m = Math.floor((ms%3600000)/60000);
    const s = Math.floor((ms%60000)/1000);
    const r = ms%1000;
    const pad = (n,w=2)=>String(n).padStart(w,'0');
    return `${pad(h)}:${pad(m)}:${pad(s)},${String(r).padStart(3,'0')}`;
  }
  export function hhmmssDot(ms){ return hhmmssmmm(ms).replace(',', '.'); }
  export function toSRT(segs){
    let i=1; const lines=[];
    for(const s of segs){
      lines.push(String(i++));
      lines.push(`${hhmmssmmm(s.startMs)} --> ${hhmmssmmm(s.endMs)}`);
      lines.push(s.text.trim());
      lines.push('');
    }
    return lines.join('\n');
  }
  export function toVTT(segs){
    const lines=['WEBVTT',''];
    for(const s of segs){
      lines.push(`${hhmmssDot(s.startMs)} --> ${hhmmssDot(s.endMs)}`);
      lines.push(s.text.trim());
      lines.push('');
    }
    return lines.join('\n');
  }
  export function downloadText(filename, text){
    const blob = new Blob([text], {type:'text/plain;charset=utf-8'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  