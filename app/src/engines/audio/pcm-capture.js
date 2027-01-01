// Loaded into the audio rendering thread only for optional uncompressed WAV.
class MonoCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(4096);
    this.used = 0;
    this.port.onmessage = () => {
      this.closed = true;
      this.port.postMessage(this.block.slice(0, this.used));
      this.port.postMessage(null);
    };
  }

  process(inputs) {
    if (this.closed) return false;
    const mono = inputs[0]?.[0];
    if (mono) {
      for (const sample of mono) {
        this.block[this.used++] = sample;
        if (this.used === this.block.length) {
          this.port.postMessage(this.block, [this.block.buffer]);
          this.block = new Float32Array(4096);
          this.used = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('nodenote-mono', MonoCapture);

