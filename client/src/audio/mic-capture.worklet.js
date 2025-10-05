class MicCaptureProcessor extends AudioWorkletProcessor {
    process(inputs){ const i=inputs[0]; if(i&&i[0]) this.port.postMessage(i[0]); return true; }
  }
  