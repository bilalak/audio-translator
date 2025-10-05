class PcmPlayerProcessor extends AudioWorkletProcessor {
    constructor(){
      super(); this.queue=[];
      this.port.onmessage = (e) => { if (e.data?.type === 'push') this.queue.push(e.data.samples); };
    }
    process(_in, outs){
      const ch = outs[0][0];
      if (!this.queue.length) { ch.fill(0); return true; }
      const next = this.queue[0];
      const n = Math.min(ch.length, next.length);
      ch.set(next.subarray(0, n));
      this.queue[0] = (n < next.length) ? next.subarray(n) : (this.queue.shift(), new Float32Array());
      return true;
    }
  }
  registerProcessor('pcm-player-processor', PcmPlayerProcessor);
  