async function loadFrame(url, signal, priority) {
  const response = await fetch(url, { signal, priority });
  if (!response.ok) throw new Error('Frame HTTP ' + response.status);
  const blob = await response.blob();

  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch {
      if (signal.aborted) throw signal.reason;
    }
  }

  // Older browsers can decode the same bytes through an Image.
  const image = new Image();
  const objectUrl = URL.createObjectURL(blob);
  try {
    image.src = objectUrl;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function createFrameSequence(canvas, settings, still, onFrame, onFailure) {
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Canvas indisponível');

  const { totalFrames, framePathPattern, concurrency } = settings;
  const decoded = new Array(totalFrames);
  const requested = new Uint8Array(totalFrames);
  const requests = new AbortController();
  const finalIndex = totalFrames - 1;

  let inFlight = 0;
  let priorityIndex = still ? finalIndex : 0;
  let drawn = -1;
  let dirty = true;
  let positionX = 0.5;
  let positionY = 0.5;

  function dispose() {
    if (requests.signal.aborted) return;
    requests.abort();
    for (const image of decoded) image?.close?.();
    decoded.fill(undefined);
    canvas.width = canvas.height = 0;
  }

  function fail() {
    if (requests.signal.aborted) return;
    dispose();
    onFailure();
  }

  function nextRequest() {
    if (still) return requested[finalIndex] ? -1 : finalIndex;
    if (!requested[0]) return 0;
    if (!requested[priorityIndex]) return priorityIndex;
    return requested.indexOf(0);
  }

  async function request(index) {
    requested[index] = 1;
    inFlight++;
    const number = String(index + 1).padStart(4, '0');
    const url = framePathPattern.replace('{frame}', number);

    try {
      const priority = index === 0 || still ? 'high' : index === priorityIndex ? 'auto' : 'low';
      const image = await loadFrame(url, requests.signal, priority);
      if (requests.signal.aborted) {
        image.close?.();
        return;
      }
      decoded[index] = image;
      onFrame();
    } catch {
      fail();
    } finally {
      inFlight--;
      fillQueue();
    }
  }

  function fillQueue() {
    if (requests.signal.aborted) return;
    while (inFlight < concurrency) {
      const next = nextRequest();
      if (next === -1) return;
      void request(next);
    }
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(canvas.clientWidth * dpr);
    const height = Math.round(canvas.clientHeight * dpr);
    const [x, y] = getComputedStyle(canvas).getPropertyValue('--hero-media-position').trim().split(/\s+/);
    const nextX = x?.endsWith('%') ? parseFloat(x) / 100 : 0.5;
    const nextY = y?.endsWith('%') ? parseFloat(y) / 100 : 0.5;
    dirty ||= width !== canvas.width || height !== canvas.height || nextX !== positionX || nextY !== positionY;
    positionX = nextX;
    positionY = nextY;
    // Setting width or height resets the canvas, even when the value stays the same.
    if (width !== canvas.width) canvas.width = width;
    if (height !== canvas.height) canvas.height = height;
  }

  function draw(progress, targetProgress) {
    const desired = still ? finalIndex : Math.round(progress * finalIndex);
    priorityIndex = still ? finalIndex : Math.round(targetProgress * finalIndex);
    fillQueue();

    // Keep the visible frame until a decoded frame is available in the right direction.
    let index = desired;
    if (!still) {
      const step = Math.sign(drawn - desired);
      while (index !== drawn && !decoded[index]) index += step;
    }

    const image = decoded[index];
    if (!image || !canvas.width || !canvas.height) return drawn !== -1;
    if (index === drawn && !dirty) return true;

    const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    try {
      context.drawImage(image, (canvas.width - width) * positionX,
        (canvas.height - height) * positionY, width, height);
    } catch {
      fail();
      return false;
    }
    drawn = index;
    dirty = false;
    return true;
  }

  canvas.addEventListener('contextlost', fail, { signal: requests.signal });
  fillQueue();
  return { resize, draw, dispose };
}
