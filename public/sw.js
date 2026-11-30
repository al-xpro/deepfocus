// DeepFocus's service worker: the album, downloaded once.
//
// The album's tracks stream from Vercel Blob into an audio element, which asks
// for them in byte ranges (a seek, a resume, Safari's first two bytes). Browsers
// don't reliably keep ranges in their HTTP cache, so a track could be fetched
// again on every visit. Here each track is downloaded once, in full, and kept in
// the Cache Storage; every range the player asks for is answered from it. While
// a track is still arriving, ranges are answered as its bytes come in, so the
// music starts at once and nothing is fetched twice.
//
// Nothing else goes through this worker: every other request is left alone.

const CACHE = "deepfocus-album-v1";
const HOST = "uenlwfg6hnx1nqe1.public.blob.vercel-storage.com";
const PATH = "/oceanic-stillness/";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Old versions of the album's cache go.
      for (const name of await caches.keys()) {
        if (name.startsWith("deepfocus-album-") && name !== CACHE) await caches.delete(name);
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.hostname !== HOST || !url.pathname.startsWith(PATH)) return;
  event.respondWith(serve(url.origin + url.pathname, event.request.headers.get("range")));
});

/** Tracks kept in memory once complete, for quick slicing. */
const complete = new Map();
/** Tracks arriving: their bytes so far, shared by every request for them. */
const arriving = new Map();

/** "bytes=START-END" or "bytes=START-": the first and last byte asked for (last may be open). */
function parseRange(header) {
  const match = /^bytes=(\d+)-(\d*)$/.exec(header ?? "");
  if (!match) return null;
  return { start: Number(match[1]), end: match[2] === "" ? null : Number(match[2]) };
}

function answer(body, range, total, type) {
  if (!range) {
    return new Response(body, { status: 200, headers: { "Content-Type": type, "Content-Length": String(total), "Accept-Ranges": "bytes" } });
  }
  const end = Math.min(range.end ?? total - 1, total - 1);
  return new Response(body, {
    status: 206,
    headers: {
      "Content-Type": type,
      "Content-Length": String(end - range.start + 1),
      "Content-Range": `bytes ${range.start}-${end}/${total}`,
      "Accept-Ranges": "bytes",
    },
  });
}

async function serve(href, rangeHeader) {
  const range = parseRange(rangeHeader);

  let blob = complete.get(href);
  if (!blob) {
    const cached = await (await caches.open(CACHE)).match(href);
    if (cached) {
      blob = await cached.blob();
      complete.set(href, blob);
    }
  }
  if (blob) {
    if (range && range.start >= blob.size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${blob.size}` } });
    const end = range ? Math.min(range.end ?? blob.size - 1, blob.size - 1) + 1 : blob.size;
    return answer(blob.slice(range ? range.start : 0, end), range, blob.size, blob.type || "audio/mp4");
  }

  const track = arriving.get(href) ?? download(href);
  let head;
  try {
    head = await track.head;
  } catch {
    // Offline or refused: let the player try the network itself.
    return fetch(href, rangeHeader ? { headers: { Range: rangeHeader } } : undefined);
  }
  if (range && range.start >= head.total) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${head.total}` } });
  const end = range ? Math.min(range.end ?? head.total - 1, head.total - 1) : head.total - 1;
  return answer(stream(track, range ? range.start : 0, end), range, head.total, head.type);
}

/** Starts a track's one download; returns its shared state. */
function download(href) {
  const track = { chunks: [], received: 0, done: false, failed: false, waiters: new Set() };
  const wake = () => {
    for (const waiter of track.waiters) waiter();
    track.waiters.clear();
  };
  track.head = (async () => {
    const response = await fetch(href, { mode: "cors", credentials: "omit" });
    if (!response.ok || !response.body) throw new Error(`album: ${response.status}`);
    const total = Number(response.headers.get("Content-Length"));
    const type = response.headers.get("Content-Type") || "audio/mp4";
    (async () => {
      const reader = response.body.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          track.chunks.push(value);
          track.received += value.byteLength;
          wake();
        }
        const blob = new Blob(track.chunks, { type });
        complete.set(href, blob);
        track.done = true;
        wake();
        try {
          const cache = await caches.open(CACHE);
          await cache.put(href, new Response(blob, { headers: { "Content-Type": type, "Content-Length": String(blob.size) } }));
        } catch {
          // Out of room: it played anyway, and it's kept in memory for this visit.
        }
      } catch {
        track.failed = true;
        wake();
      } finally {
        arriving.delete(href);
      }
    })();
    return { total: total || Number.MAX_SAFE_INTEGER, type };
  })();
  track.head.catch(() => arriving.delete(href));
  arriving.set(href, track);
  return track;
}

/** The bytes from `start` to `end` (inclusive) of a track still arriving, as they come. */
function stream(track, start, end) {
  let position = start;
  return new ReadableStream({
    async pull(controller) {
      while (position > end || position >= track.received) {
        if (position > end) return controller.close();
        if (track.failed) return controller.error(new Error("album: download failed"));
        if (track.done) return controller.close();
        await new Promise((resolve) => track.waiters.add(resolve));
      }
      // Copy what has arrived past `position`, up to `end`.
      let offset = 0;
      const parts = [];
      const until = Math.min(track.received, end + 1);
      for (const chunk of track.chunks) {
        const chunkEnd = offset + chunk.byteLength;
        if (chunkEnd > position && offset < until) {
          parts.push(chunk.subarray(Math.max(0, position - offset), Math.min(chunk.byteLength, until - offset)));
        }
        offset = chunkEnd;
        if (offset >= until) break;
      }
      for (const part of parts) controller.enqueue(part);
      position = until;
      if (position > end) controller.close();
    },
  });
}
