// mic-capture.worklet.js

class MicCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    try {
      console.log('[MicCaptureProcessor] Initialized');
    } catch (err) {
      // Logging errors in constructor
      console.error('[MicCaptureProcessor] Initialization error:', err);
    }
  }

  process(inputs, outputs, parameters) {
    try {
      const input = inputs[0];
      if (!input || input.length === 0 || !input[0]) {
        console.warn('[MicCaptureProcessor] No input data received');
        return true;
      }

      const channelData = input[0]; // Assuming mono input
      const float32Array = new Float32Array(channelData.length);
      float32Array.set(channelData);

      // Debug: Log the first few samples
      console.log('[MicCaptureProcessor] Audio frame received:', float32Array.slice(0, 5));

      // Send the audio data to the main thread
      this.port.postMessage(float32Array);
    } catch (err) {
      console.error('[MicCaptureProcessor] Processing error:', err);
    }

    // Return true to keep processor alive
    return true;
  }
}

try {
  registerProcessor('mic-capture-processor', MicCaptureProcessor);
  console.log('[MicCaptureProcessor] Processor registered successfully');
} catch (err) {
  console.error('[MicCaptureProcessor] Failed to register processor:', err);
}
