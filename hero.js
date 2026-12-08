import { createFrameSequence } from './hero-frames.js';

const settings = {
  endTime: 7.5,
  damping: 15,
  mobileEase: 0.15,
  seekThreshold: 0.015,
  reducedMotionProgress: 0.6,
  useCanvasOnDesktop: false,
  totalFrames: 48,
  framePathPattern: './assets/frames/carne-{frame}.webp',
  concurrency: 5,
};

const clampProgress = value => Math.min(1, Math.max(0, value));

function mountHeroIntro(section) {
  const stage = section.querySelector('.hero');
  const copy = stage.querySelector('.hero-copy');
  const video = stage.querySelector('video');
  const canvas = stage.querySelector('canvas');
  const header = document.querySelector('.header');
  const mobile = matchMedia('(max-width: 768px)');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const events = new AbortController();
  const passive = { passive: true, signal: events.signal };
  const listeners = { signal: events.signal };

  let frame = 0;
  let previousTime = 0;
  let currentProgress = null;
  let targetProgress = 0;
  let lastCopyProgress = null;
  let layoutDirty = true;
  let scrollDirty = true;
  let scrollDistance = 1;
  let scrub = false;
  let renderer;
  let frameSequence;
  let canvasFailed = false;
  let videoFailed = false;

  function schedule() {
    if (!frame && !document.hidden && !events.signal.aborted) {
      frame = requestAnimationFrame(update);
    }
  }

  function onScroll() {
    scrollDirty = true;
    if (scrub) schedule();
  }

  function onLayout() {
    layoutDirty = true;
    schedule();
  }

  function unloadVideo() {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }

  function onCanvasFailure() {
    canvasFailed = true;
    selectRenderer();
  }

  function selectRenderer() {
    const still = reducedMotion.matches;
    const useCanvas = !canvasFailed && (mobile.matches || settings.useCanvasOnDesktop || still);
    const next = useCanvas ? (still ? 'still' : 'frames') : 'video';
    if (next === renderer) {
      onLayout();
      return;
    }

    const hadVideo = renderer === 'video';
    renderer = next;
    section.classList.remove('has-video', 'has-canvas');
    frameSequence?.dispose();
    frameSequence = undefined;

    if (renderer === 'video') {
      videoFailed = false;
      video.muted = true;
      video.src = video.dataset.src;
      video.pause();
    } else {
      // Leave the MP4 off the network while the WebP sequence is active.
      if (hadVideo) unloadVideo();
      try {
        frameSequence = createFrameSequence(canvas, settings, still, schedule, onCanvasFailure);
      } catch {
        onCanvasFailure();
        return;
      }
    }
    onLayout();
  }

  function measure() {
    section.style.setProperty('--hero-nav-height', header.offsetHeight + 'px');

    const style = getComputedStyle(stage);
    const requiredHeight = copy.offsetHeight + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    scrub = !reducedMotion.matches && !videoFailed && requiredHeight <= parseFloat(style.minHeight) + 1;
    section.classList.toggle('is-scrubbing', scrub);
    scrollDistance = Math.max(1, section.offsetHeight - stage.offsetHeight);
    frameSequence?.resize();
    layoutDirty = false;
    scrollDirty = true;
  }

  function updateVideo() {
    if (video.readyState < 2 || !Number.isFinite(video.duration) || video.seeking) return;

    const lastFrame = Math.max(0, video.duration - settings.seekThreshold);
    const end = Math.min(settings.endTime, lastFrame);
    const still = reducedMotion.matches;
    const time = still ? Math.min(video.duration * settings.reducedMotionProgress, lastFrame) : currentProgress * end;
    const needsSeek = Math.abs(time - video.currentTime) > settings.seekThreshold;

    if (!still || !needsSeek) section.classList.add('has-video');
    if (needsSeek) video.currentTime = time;
  }

  function update(now) {
    frame = 0;
    if (layoutDirty) measure();
    if (scrollDirty) {
      targetProgress = scrub ? clampProgress(-section.getBoundingClientRect().top / scrollDistance) : 0;
      section.classList.toggle('has-scrolled', targetProgress > 0.006);
      scrollDirty = false;
    }

    const elapsed = previousTime ? Math.min((now - previousTime) / 1000, 0.05) : 1 / 60;
    const factor = mobile.matches
      ? 1 - Math.pow(1 - settings.mobileEase, elapsed * 60)
      : 1 - Math.exp(-settings.damping * elapsed);
    if (currentProgress === null || !scrub) currentProgress = targetProgress;
    else currentProgress += (targetProgress - currentProgress) * factor;

    if (Math.abs(targetProgress - currentProgress) < 0.0005) currentProgress = targetProgress;

    const copyProgress = scrub ? clampProgress((currentProgress - 0.12) / 0.8) : 0;
    if (copyProgress !== lastCopyProgress) {
      const fade = copyProgress * copyProgress * (3 - 2 * copyProgress);
      stage.style.setProperty('--hero-copy-opacity', (1 - 0.18 * fade).toFixed(3));
      stage.style.setProperty('--hero-copy-shift', (-18 * fade).toFixed(2) + 'px');
      lastCopyProgress = copyProgress;
    }

    if (renderer === 'video' && !videoFailed) updateVideo();
    else if (frameSequence?.draw(currentProgress, targetProgress)) section.classList.add('has-canvas');

    const moving = currentProgress !== targetProgress;
    previousTime = moving ? now : 0;
    if (moving) schedule();
  }

  function stop() {
    events.abort();
    observer.disconnect();
    cancelAnimationFrame(frame);
    frameSequence?.dispose();
    if (renderer === 'video') unloadVideo();
    section.classList.remove('is-scrubbing', 'has-video', 'has-canvas', 'has-scrolled');
  }

  function onVisibility() {
    if (document.hidden) {
      cancelAnimationFrame(frame);
      frame = previousTime = 0;
    } else {
      onLayout();
    }
  }

  const observer = new ResizeObserver(onLayout);
  observer.observe(header);
  observer.observe(copy);
  observer.observe(canvas.parentElement);

  window.addEventListener('scroll', onScroll, passive);
  window.addEventListener('resize', onLayout, passive);
  mobile.addEventListener('change', selectRenderer, listeners);
  reducedMotion.addEventListener('change', selectRenderer, listeners);
  document.addEventListener('visibilitychange', onVisibility, listeners);
  video.addEventListener('loadedmetadata', schedule, listeners);
  video.addEventListener('loadeddata', schedule, listeners);
  video.addEventListener('canplay', schedule, listeners);
  video.addEventListener('seeked', schedule, listeners);
  video.addEventListener('error', () => {
    if (renderer !== 'video') return;
    videoFailed = true;
    section.classList.remove('has-video');
    onLayout();
  }, listeners);

  selectRenderer();
  return stop;
}

const intro = document.querySelector('.hero-intro');
let dispose;
function start() {
  if (intro && !dispose) dispose = mountHeroIntro(intro);
}
start();
window.addEventListener('pagehide', () => {
  dispose?.();
  dispose = undefined;
});
window.addEventListener('pageshow', event => {
  if (event.persisted) start();
});
