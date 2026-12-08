const settings = {
  endTime: 7.5,
  damping: 15,
  seekThreshold: 0.015,
  reducedMotionProgress: 0.6,
};

const clampProgress = value => Math.min(1, Math.max(0, value));

function mountVideoIntro(section) {
  const stage = section.querySelector('.hero');
  const copy = section.querySelector('.hero-copy');
  const video = stage.querySelector('video');
  const header = document.querySelector('.header');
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

  function measure() {
    section.style.setProperty('--hero-nav-height', header.offsetHeight + 'px');

    const style = getComputedStyle(stage);
    const requiredHeight = copy.offsetHeight + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    scrub = !reducedMotion.matches && requiredHeight <= parseFloat(style.minHeight) + 1;
    section.classList.toggle('is-scrubbing', scrub);
    scrollDistance = Math.max(1, section.offsetHeight - stage.offsetHeight);
    layoutDirty = false;
    scrollDirty = true;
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
    const factor = 1 - Math.exp(-settings.damping * elapsed);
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

    if (video.readyState >= 2 && Number.isFinite(video.duration) && !video.seeking) {
      const lastFrame = Math.max(0, video.duration - settings.seekThreshold);
      const end = Math.min(settings.endTime, lastFrame);
      const time = reducedMotion.matches ? Math.min(video.duration * settings.reducedMotionProgress, lastFrame)
        : currentProgress * end;

      const needsSeek = Math.abs(time - video.currentTime) > settings.seekThreshold;
      if (!reducedMotion.matches || !needsSeek) section.classList.add('has-video');
      if (needsSeek) video.currentTime = time;
    }

    const moving = currentProgress !== targetProgress;
    previousTime = moving ? now : 0;
    if (moving) schedule();
  }

  function resetProgress() {
    currentProgress = null;
    previousTime = 0;
    section.classList.remove('has-video');
    onLayout();
  }

  function stop() {
    events.abort();
    observer.disconnect();
    cancelAnimationFrame(frame);
    video.pause();
    section.classList.remove('is-scrubbing', 'has-video', 'has-scrolled');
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

  window.addEventListener('scroll', onScroll, passive);
  window.addEventListener('resize', onLayout, passive);
  reducedMotion.addEventListener('change', resetProgress, listeners);
  document.addEventListener('visibilitychange', onVisibility, listeners);
  video.addEventListener('loadedmetadata', resetProgress, listeners);
  video.addEventListener('loadeddata', schedule, listeners);
  video.addEventListener('canplay', schedule, listeners);
  video.addEventListener('seeked', schedule, listeners);
  video.addEventListener('error', stop, listeners);

  video.muted = true;
  video.pause();
  if (video.error) stop();
  else schedule();

  return stop;
}

const intro = document.querySelector('.hero-intro');
let dispose;
function start() {
  if (intro && !dispose) dispose = mountVideoIntro(intro);
}
start();
window.addEventListener('pagehide', () => {
  dispose?.();
  dispose = undefined;
});
window.addEventListener('pageshow', event => {
  if (event.persisted) start();
});
