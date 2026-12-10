import type { QualityOptions, QualityState } from '@luxy/remote-protocol';
import { AutoVideoBitrate, type VideoPathSample } from '../../shared/auto-video-bitrate.js';
import { CONTENT_HINT, DEGRADATION_PREFERENCE, encodingFor } from '../../shared/codec-preferences.js';

type Effective = NonNullable<QualityState['effective']>;

/** Un escritor por RTCRtpSender; un rechazo conserva la última selección confirmada. */
export class LiveVideoQuality {
  private queue = Promise.resolve();
  private selected?: QualityOptions;
  private effective?: Effective;
  private controller: AutoVideoBitrate | undefined;
  private appliedBitrate: number | undefined;

  constructor(
    private readonly sender: RTCRtpSender,
    private readonly track: MediaStreamTrack,
    private readonly sourceHeight: () => number,
    private readonly current: () => boolean,
    private readonly notify: (state: QualityState) => void,
  ) {}

  select(request: QualityOptions, requestSeq?: number): Promise<void> {
    return this.enqueue(() => this.apply(request, requestSeq));
  }

  resize(): Promise<void> {
    return this.enqueue(() => this.selected && this.apply(this.selected));
  }

  observe(sample: VideoPathSample): Promise<void> {
    return this.enqueue(() => {
      if (!this.selected || !this.controller) return;
      this.controller.observe(sample);
      if (this.controller.bitrateBps !== this.appliedBitrate) return this.apply(this.selected);
    });
  }

  private enqueue(operation: () => Promise<void> | undefined): Promise<void> {
    const run = async () => { if (this.current()) await operation(); };
    this.queue = this.queue.then(run, run);
    return this.queue;
  }

  private async apply(request: QualityOptions, requestSeq?: number): Promise<void> {
    const limits = encodingFor(request, this.sourceHeight());
    const custom = request.preset === 'custom';
    const adaptivePreset = request.preset === 'auto' || (request.preset === 'custom' && request.adaptiveBitrate)
      ? request.preset : undefined;
    const controller = adaptivePreset
      ? this.selected?.preset === request.preset && this.controller?.ceilingBps === limits.maxBitrate
        ? this.controller : new AutoVideoBitrate(limits.maxBitrate, adaptivePreset)
      : undefined;
    const bitrate = controller?.bitrateBps ?? limits.maxBitrate;
    const priorHint = this.track.contentHint;
    let updated = false;
    try {
      const parameters = this.sender.getParameters();
      parameters.degradationPreference = (custom && request.degradationPreference) || DEGRADATION_PREFERENCE;
      if (!parameters.encodings.length) parameters.encodings = [{}];
      for (const encoding of parameters.encodings) {
        encoding.maxBitrate = bitrate;
        encoding.maxFramerate = limits.maxFramerate;
        encoding.scaleResolutionDownBy = limits.scaleResolutionDownBy;
      }
      this.track.contentHint = (custom && request.contentHint) || CONTENT_HINT;
      await this.sender.setParameters(parameters);
      updated = true;
    } catch {
      if (this.current() && this.track.contentHint !== priorHint) {
        try { this.track.contentHint = priorHint; } catch { /* la pista puede haber terminado */ }
      }
    }
    if (!this.current()) return;
    if (updated) {
      this.selected = request;
      this.controller = controller;
      this.appliedBitrate = bitrate;
      this.effective = { preset: request.preset, adaptiveBitrate: !!controller,
        ...(custom && request.maxHeight !== undefined ? { maxHeight: request.maxHeight } : {}) };
      const hint = this.track.contentHint;
      if (hint === 'motion' || hint === 'text' || hint === 'detail') this.effective.contentHint = hint;
      try {
        const applied = this.sender.getParameters();
        const encoding = applied.encodings[0];
        this.effective.maxFps = encoding?.maxFramerate;
        this.effective.maxBitrateKbps = encoding?.maxBitrate === undefined ? undefined : encoding.maxBitrate / 1000;
        this.effective.scaleResolutionDownBy = encoding?.scaleResolutionDownBy;
        this.effective.degradationPreference = applied.degradationPreference;
      } catch { /* Algunos motores no ofrecen lectura posterior al cambio. */ }
    }
    this.notify({ type: 'quality.state', status: updated ? 'applied' : 'rejected', requestSeq, effective: this.effective });
  }
}
