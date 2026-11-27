/** Mide lo presentado por el elemento de vídeo, incluidos intervalos sin avance. */
export function measureVideoRate(
  video: Pick<HTMLVideoElement, 'getVideoPlaybackQuality'>,
  report: (fps: number) => void,
): () => void {
  if (typeof video.getVideoPlaybackQuality !== 'function') return () => {};
  let previous = video.getVideoPlaybackQuality();
  const timer = setInterval(() => {
    const current = video.getVideoPlaybackQuality();
    const elapsed = current.creationTime - previous.creationTime;
    const total = current.totalVideoFrames - previous.totalVideoFrames;
    const dropped = current.droppedVideoFrames - previous.droppedVideoFrames;
    previous = current;
    if (elapsed <= 0 || total < 0 || dropped < 0 || dropped > total) return;
    report(Math.round((total - dropped) * 1000 / elapsed));
  }, 2000);
  return () => clearInterval(timer);
}
