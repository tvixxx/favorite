// Опциональная локальная диагностика для /library/collection?perf в режиме Vite dev.
// В Performance / User Timing попадают только числовые времена и фиксированные группы действий.
export function interactionBudget(
  durations: number[],
  count: number
): number | undefined {
  return [...durations].sort((a, b) => b - a)[Math.floor(count / 50)];
}

export function layoutScore() {
  let first = 0,
    last = 0,
    score = 0,
    max = 0;

  return (time: number, value: number, hadRecentInput: boolean) => {
    if (hadRecentInput) return max;
    if (!score || time - last >= 1000 || time - first >= 5000) {
      score = 0;
      first = time;
    }

    score += value;
    last = time;
    max = Math.max(max, score);

    return max;
  };
}

export function requestGroup(path: string) {
  const key = path.replace(/^\/api\//, "/");

  if (/^\/users\/[^/]+\/movies\/page$/.test(key)) return "collection";
  if (/^\/users\/[^/]+\/lists\/membership$/.test(key)) return "lists";
  if (key === "/movies/page") return "catalog";
  if (key === "/actors/library") return "actors";
}

export function installLocalPerformance() {
  const observers: PerformanceObserver[] = [];
  const controller = new AbortController();
  const signal = controller.signal;
  const options = { capture: true, signal };
  const score = layoutScore();
  const times = new Map<number, number>();
  const starts = new Map<string, number>();

  function record(
    name: string,
    start: number,
    duration: number,
    detail?: number
  ) {
    if (signal.aborted || duration < 0) return;

    const label = "fv:" + name;

    if (performance.getEntriesByName(label, "measure").length >= 100)
      performance.clearMeasures(label);
    performance.measure(label, { start, duration, detail });
  }

  function observe(type: string, receive: (entry: PerformanceEntry) => void) {
    if (!PerformanceObserver.supportedEntryTypes.includes(type)) return;

    const observer = new PerformanceObserver((entries) =>
      entries.getEntries().forEach(receive)
    );

    observer.observe({
      type,
      buffered: true,
      ...(type === "event" ? { durationThreshold: 16 } : {}),
    });

    observers.push(observer);
  }

  observe("navigation", (entry) =>
    record("ttfb", 0, (entry as PerformanceNavigationTiming).responseStart)
  );

  observe("largest-contentful-paint", (entry) =>
    record("lcp", 0, entry.startTime)
  );

  observe("long-animation-frame", (entry) =>
    record("long-frame", entry.startTime, entry.duration)
  );

  observe("longtask", (entry) =>
    record("blocking", entry.startTime + 50, entry.duration - 50)
  );

  observe("layout-shift", (entry) => {
    const shift = entry as PerformanceEntry & {
      value: number;
      hadRecentInput: boolean;
    };

    if (!shift.hadRecentInput)
      record(
        "cls",
        entry.startTime,
        0,
        score(entry.startTime, shift.value, false)
      );
  });

  function onInteraction(entry: PerformanceEntry) {
    const event = entry as PerformanceEventTiming & { interactionId?: number };

    if (
      !event.interactionId ||
      (times.get(event.interactionId) ?? -1) >= event.duration
    )
      return;
    times.set(event.interactionId, event.duration);
    record(
      "input-delay",
      event.startTime,
      event.processingStart - event.startTime
    );

    record(
      "handler",
      event.processingStart,
      event.processingEnd - event.processingStart
    );

    record("interaction", event.startTime, event.duration);

    const presentation = event.startTime + event.duration - event.processingEnd;

    if (presentation > 0)
      record("presentation", event.processingEnd, presentation);
  }

  observe("event", onInteraction);
  observe("first-input", onInteraction);
  function ready(name: string, start: number) {
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        record(name, start, performance.now() - start)
      )
    );
  }

  document.addEventListener(
    "input",
    (e) => {
      const field = e.target;

      if (!(field instanceof HTMLInputElement)) return;
      if (field.closest(".collection-filters"))
        starts.set("collection", performance.now());
      if (field.closest(".catalog-filters"))
        starts.set("catalog", performance.now());
      if (field.closest(".library-hero__search"))
        starts.set("actors", performance.now());
    },
    options
  );

  document.addEventListener(
    "click",
    (e) => {
      if (!(e.target instanceof Element)) return;
      if (
        e.target.closest(
          ".lists-modal__apply,.lists-modal--quick .choice,.lists-modal--inline .choice"
        )
      )
        starts.set("lists", performance.now());
      if (e.target.closest("a.library-subnav__chip")) starts.clear();
    },
    options
  );

  observe("resource", (entry) => {
    const item = entry as PerformanceResourceTiming;
    const group = requestGroup(new URL(item.name).pathname);

    if (!group) return;
    record(group + ":request", item.startTime, item.duration);

    const from = starts.get(group);

    if (from === undefined || item.startTime < from) return;
    starts.delete(group);
    if (item.responseStatus >= 200 && item.responseStatus < 300)
      ready(group + ":feedback", from);
  });

  let hmrStart = 0;

  import.meta.hot?.on("vite:beforeUpdate", () => {
    hmrStart = performance.now();
  });

  import.meta.hot?.on("vite:afterUpdate", () => {
    if (hmrStart) ready("hmr", hmrStart);
    hmrStart = 0;
  });

  document.addEventListener(
    "visibilitychange",
    () => {
      if (!document.hidden) return;

      const count =
        (performance as Performance & { interactionCount?: number })
          .interactionCount ?? times.size;
      const inp = interactionBudget([...times.values()], count);

      if (inp !== undefined)
        record("inp-estimate", performance.now() - inp, inp);
    },
    { signal }
  );

  import.meta.hot?.dispose(() => {
    controller.abort();
    for (const observer of observers) observer.disconnect();
  });
}
