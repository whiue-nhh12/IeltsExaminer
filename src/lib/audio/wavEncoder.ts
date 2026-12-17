export async function toWav(blob: Blob): Promise<Blob> {
  const AudioCtx = window.AudioContext || ((window as any).webkitAudioContext as typeof AudioContext);
  const ctx = new AudioCtx();
  const targetRate = 16000;

  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    const targetLength = Math.max(1, Math.ceil(decoded.duration * targetRate));
    let samples: Float32Array;

    if (typeof OfflineAudioContext !== "undefined") {
      const offline = new OfflineAudioContext(1, targetLength, targetRate);
      const source = offline.createBufferSource();
      source.buffer = decoded;
      source.connect(offline.destination);
      source.start(0);
      const rendered = await offline.startRendering();
      samples = rendered.getChannelData(0);
    } else {
      const ratio = decoded.sampleRate / targetRate;
      samples = new Float32Array(targetLength);
      for (let i = 0; i < targetLength; i++) {
        const pos = i * ratio;
        const idx = Math.floor(pos);
        const frac = pos - idx;
        let sum = 0;
        for (let c = 0; c < decoded.numberOfChannels; c++) {
          const ch = decoded.getChannelData(c);
          const s0 = ch[idx] ?? 0;
          const s1 = ch[Math.min(idx + 1, ch.length - 1)] ?? s0;
          sum += s0 + (s1 - s0) * frac;
        }
        samples[i] = sum / decoded.numberOfChannels;
      }
    }

    const out = new ArrayBuffer(44 + samples.length * 2);
    const v = new DataView(out);
    const writeStr = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i++) v.setUint8(offset + i, str.charCodeAt(i));
    };

    writeStr(0, "RIFF");
    v.setUint32(4, 36 + samples.length * 2, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, targetRate, true);
    v.setUint32(28, targetRate * 2, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    writeStr(36, "data");
    v.setUint32(40, samples.length * 2, true);

    for (let i = 0; i < samples.length; i++) {
      const clamped = Math.max(-1, Math.min(1, samples[i]));
      v.setInt16(44 + i * 2, clamped * (clamped < 0 ? 32768 : 32767), true);
    }

    return new Blob([out], { type: "audio/wav" });
  } finally {
    if (ctx.state !== "closed") {
      await ctx.close().catch(() => {});
    }
  }
}
