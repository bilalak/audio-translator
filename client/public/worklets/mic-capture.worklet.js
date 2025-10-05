// mic-capture.worklet.js

class MicCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frameCount = 0;

    try {
      console.log('[MicCaptureProcessor] Initialized');
    } catch (err) {
      console.error('[MicCaptureProcessor] Initialization error:', err);
    }
  }

  process(inputs, outputs, parameters) {
    try {
      const input = inputs[0];
      if (!input || input.length === 0 || !input[0]) {
        return true; // No input, skip processing
      }

      const channelData = input[0]; // Mono input
      this.frameCount++;

      // Reuse buffer to reduce GC pressure
      const buffer = new Float32Array(channelData.length);
      buffer.set(channelData);

      // Send audio frame to main thread
      this.port.postMessage(buffer);

      // Optional: Log every 100 frames for debugging
      if (this.frameCount % 100 === 0) {
        console.log(`[MicCaptureProcessor] Frame ${this.frameCount}, samples:`, buffer);
      }

    } catch (err) {
      console.error('[MicCaptureProcessor] Processing error:', err);
    }

    return true; // Keep processor alive
  }
}

try {
  registerProcessor('mic-capture-processor', MicCaptureProcessor);
  console.log('[MicCaptureProcessor] Processor registered successfully');
} catch (err) {
  console.error('[MicCaptureProcessor] Failed to register processor:', err);
}