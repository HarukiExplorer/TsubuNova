// Both renderers use the same clock and notify listeners after rendering.
// A long tick visits each marker at most once, in order of first crossing.
const byTime = (a, b) => a.time - b.time;
const noCues = [];
function crossedMarkers(markers, from, to, wrapped, fullCycle, includeZero) {
  let tail, head;
  for (const m of markers) {
    if ((includeZero && m.time === 0) || (m.time > from && (wrapped || m.time <= to))) (tail ??= []).push(m);
    else if (wrapped && (fullCycle || m.time <= to)) (head ??= []).push(m);
  }
  // Allocate only on a crossing. Stable sorts keep simultaneous cues in author order.
  if (!head) return tail?.sort(byTime) ?? noCues;
  return (tail ?? []).sort(byTime).concat(head.sort(byTime));
}

export function updatePlayback(instance, dt) {
  if (instance._destroyed) return;
  if (!instance.playing) { instance.renderFrame(); return; }

  const { time: from, duration, _playbackVersion: version } = instance;
  const elapsed = dt * instance.speed;
  const end = from + elapsed;
  const loop = instance.loop && duration > 0;
  const wrapped = loop && end >= duration;
  const completed = !loop && end >= duration;
  let to = loop ? end % duration : Math.min(end, duration);
  if (loop && to < 0) to += duration;
  if (completed) instance.playing = false;
  instance.time = to;
  instance.renderFrame();
  if (instance._destroyed || instance._playbackVersion !== version) return;

  const includeZero = instance._zeroCuePending;
  instance._zeroCuePending = false;
  const markers = instance.project.markers;
  if (instance._cueListeners.size && markers?.length) {
    for (const m of crossedMarkers(markers, from, to, wrapped, elapsed >= duration, includeZero)) {
      const info = { id: m.cue?.id ?? m.name, name: m.name, time: m.time, instance };
      for (const fn of [...instance._cueListeners]) {
        if (instance._destroyed || instance._playbackVersion !== version) return;
        fn(info);
      }
    }
  }
  // A cue may have replaced this run, even in the last callback. Once a
  // completion starts, deliver it to all listeners unless one destroys it.
  if (!completed || instance._playbackVersion !== version || instance._destroyed) return;
  for (const fn of [...instance._listeners]) {
    if (instance._destroyed) return;
    fn(instance);
  }
}
