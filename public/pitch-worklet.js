class PitchCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.hop = 512;
    this.pending = new Float32Array(0);
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel || channel.length === 0) return true;

    const merged = new Float32Array(this.pending.length + channel.length);
    merged.set(this.pending, 0);
    merged.set(channel, this.pending.length);

    let offset = 0;
    while (merged.length - offset >= this.hop) {
      const hop = merged.slice(offset, offset + this.hop);
      this.port.postMessage({ samples: hop }, [hop.buffer]);
      offset += this.hop;
    }
    this.pending = merged.slice(offset);
    return true;
  }
}

registerProcessor('pitch-capture', PitchCaptureProcessor);
