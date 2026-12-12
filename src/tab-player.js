// Playback is controlled via YouTube's IFrame API. Pixels only come from
// the tab the user has explicitly shared, cropped by Chrome to the player.
let apiPromise;
function youtubeAPI() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!apiPromise)
    apiPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const timeout = setTimeout(failed, 16000);
      function failed() {
        clearTimeout(timeout);
        script.remove();
        apiPromise = null;
        reject(Error("유튜브 플레이어에 연결하지 못했어요."));
      }
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timeout);
        resolve(window.YT);
      };
      script.onerror = failed;
      script.src = "https://www.youtube.com/iframe_api";
      document.head.append(script);
    });
  return apiPromise;
}
export const canSharePlayer = () =>
  Boolean(
    navigator.mediaDevices?.getDisplayMedia && window.CropTarget?.fromElement,
  );
export async function startPlayer(container, id, signal) {
  const YT = await youtubeAPI();
  signal.throwIfAborted();
  const host = document.createElement("div");
  container.replaceChildren(host);
  return new Promise((resolve, reject) => {
    let player;
    let active = false;
    let failure = null;
    let lastTime = 0,
      lastRetry = -Infinity,
      retries = 0,
      retryTimer;
    let recovering = false;
    const timer = setTimeout(
      () => fail("재생이 지연되고 있어요. 영상 파일로 다시 시도해주세요."),
      30000,
    );
    const close = () => {
      clearTimeout(timer);
      clearTimeout(retryTimer);
      signal.removeEventListener("abort", abort);
      player?.destroy();
      player = null;
    };
    const abort = () => {
      close();
      reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
    function fail(message) {
      failure = Error(message);
      if (!active) {
        close();
        reject(failure);
      }
    }
    player = new YT.Player(host, {
      videoId: id,
      host: "https://www.youtube-nocookie.com",
      width: "100%",
      height: "100%",
      playerVars: {
        playsinline: 1,
        controls: 0,
        fs: 0,
        rel: 0,
        origin: location.origin,
      },
      events: {
        onReady: ({ target }) => {
          if (signal.aborted) return;
          target.mute();
          target.playVideo();
        },
        onAutoplayBlocked: () =>
          fail("자동 재생이 차단됐어요. 영상 탭을 직접 연결해주세요."),
        onError: ({ data, target }) => {
          if (signal.aborted || !player) return;
          // Only temporary HTML5 playback failures are retryable. Never
          // retry a private video, a blocked embed or an invalid video id.
          if (data === 5 && active && !recovering && target.loadVideoById) {
            if (lastTime - lastRetry > 10) retries = 0;
            if (++retries <= 2) {
              lastRetry = lastTime;
              recovering = true;
              retryTimer = setTimeout(() => {
                if (!player || signal.aborted) return;
                recovering = false;
                // Replay a short lead-in on the first retry. If that also
                // fails, restart at the next sampling instant.
                const resume =
                  retries === 1 ? Math.max(0, lastTime - 4.5) : lastTime + 0.2;
                target.loadVideoById(id, resume);
              }, 800);
              return;
            }
          }
          fail(
            data === 5
              ? "유튜브 재생이 중단됐어요. 영상 파일로 다시 시도해주세요."
              : "이 영상은 사이트에서 재생할 수 없어요. 유튜브 탭을 직접 연결해주세요.",
          );
        },
        onStateChange: ({ data, target }) => {
          if (active || data !== 1 || signal.aborted) return;
          clearTimeout(timer);
          active = true;
          resolve({
            close,
            title: target.getVideoData?.()?.title || "YouTube 악보",
            sample() {
              if (failure) throw failure;
              const state = target.getPlayerState();
              const time = target.getCurrentTime();
              const duration = target.getDuration();
              if (recovering || time < lastTime - 0.1) {
                return {
                  playing: false,
                  ended: state === 0 && !recovering,
                  preparing: true,
                };
              }
              if (state === 1 && Number.isFinite(time)) lastTime = time;
              return {
                ended: state === 0,
                playing: state === 1,
                time,
                duration,
              };
            },
          });
        },
      },
    });
  });
}
export async function requestVideoTab(container, signal) {
  const self = Boolean(container);
  const width = self
    ? Math.min(1920, Math.ceil(container.clientWidth * devicePixelRatio))
    : 0;
  const height = self
    ? Math.min(1080, Math.ceil(container.clientHeight * devicePixelRatio))
    : 0;
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: {
      frameRate: 15,
      displaySurface: "browser",
      // Avoid Chrome resizing the captured tab's embedded player to a
      // higher virtual resolution and clipping the right and bottom edges.
      ...(self
        ? {
            width: { ideal: width, max: width },
            height: { ideal: height, max: height },
          }
        : {}),
    },
    audio: false,
    preferCurrentTab: self,
    selfBrowserSurface: self ? "include" : "exclude",
    monitorTypeSurfaces: "exclude",
    surfaceSwitching: "exclude",
  });
  const stop = () => stream.getTracks().forEach((t) => t.stop());
  signal.addEventListener("abort", stop, { once: true });
  try {
    signal.throwIfAborted();
    const [track] = stream.getVideoTracks();
    if (
      track.getSettings().displaySurface &&
      track.getSettings().displaySurface !== "browser"
    )
      throw Error("브라우저 탭을 선택해주세요.");
    if (self) {
      try {
        await track.cropTo(await CropTarget.fromElement(container));
      } catch {
        throw Error("공유 창에서 ‘현재 탭’을 선택해주세요.");
      }
    }
    signal.throwIfAborted();
    return stream;
  } catch (e) {
    stop();
    throw e;
  }
}
