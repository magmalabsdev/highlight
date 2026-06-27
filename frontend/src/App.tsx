import { useEffect, useRef } from "react";
import { streamUrl } from "./api";
import TopBar from "./components/TopBar";
import AnalysisPanel from "./panels/AnalysisPanel";
import ImportsPanel from "./panels/ImportsPanel";
import SettingsPanel from "./panels/SettingsPanel";
import { useStore } from "./store";
import Timeline from "./timeline/Timeline";

export default function App() {
  const mediaRef = useRef<HTMLVideoElement>(null);
  const selected = useStore((s) => s.selectedTrack());
  const playing = useStore((s) => s.playing);
  const playhead = useStore((s) => s.playhead);
  const setPlayhead = useStore((s) => s.setPlayhead);
  const setPlaying = useStore((s) => s.setPlaying);
  const mediaId = selected?.mediaId;

  const playheadRef = useRef(playhead);
  playheadRef.current = playhead;

  // Start/stop the playback element when the play state toggles.
  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;
    if (playing) {
      if (Math.abs(el.currentTime - playheadRef.current) > 0.1) {
        try {
          el.currentTime = playheadRef.current;
        } catch {
          /* not seekable yet */
        }
      }
      el.play().catch(() => setPlaying(false));
    } else {
      el.pause();
    }
  }, [playing, mediaId, setPlaying]);

  // While playing, follow the media element's clock.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const el = mediaRef.current;
      if (el) {
        setPlayhead(el.currentTime);
        if (el.ended) setPlaying(false);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, setPlayhead, setPlaying]);

  // While paused, seek the media element to the scrubbed playhead.
  useEffect(() => {
    if (playing) return;
    const el = mediaRef.current;
    if (el && Math.abs(el.currentTime - playhead) > 0.08) {
      try {
        el.currentTime = playhead;
      } catch {
        /* ignore */
      }
    }
  }, [playhead, playing]);

  return (
    <div className="app">
      <div className="top">
        <TopBar />
      </div>
      <div className="left">
        <ImportsPanel />
      </div>
      <div className="center">
        <AnalysisPanel />
      </div>
      <div className="right">
        <SettingsPanel />
      </div>
      <div className="timeline">
        <Timeline />
      </div>
      {mediaId && (
        <video
          ref={mediaRef}
          key={mediaId}
          src={streamUrl(mediaId)}
          style={{ display: "none" }}
          preload="auto"
        />
      )}
    </div>
  );
}
