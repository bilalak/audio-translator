export function floatTo16BitPCM(float32) {
    const out = new Int16Array(float32.length);
    for (let i = 0; i < float32.length; i++) {
      const s = Math.max(-1, Math.min(1, float32[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  export function int16ToFloat32(int16) {
    const out = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) out[i] = int16[i] / 0x8000;
    return out;
  }
  export function bytesToBase64(bytes) {
    let binary = ''; const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }
  export function base64ToBytes(base64) {
    const binary = atob(base64); const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  export function resampleFloat32(float32, fromRate, toRate) {
    if (fromRate === toRate) return float32;
    const ratio = toRate / fromRate;
    const newLength = Math.round(float32.length * ratio);
    const result = new Float32Array(newLength);
    let t = 0;
    for (let i = 0; i < newLength; i++) {
      const idx = t | 0; const frac = t - idx;
      const s0 = float32[idx] || 0; const s1 = float32[idx + 1] || 0;
      result[i] = s0 + (s1 - s0) * frac; t += 1 / ratio;
    }
    return result;
  