import { type ReactNode, useEffect, useRef, useState } from "react";
import { wantsStill } from "./scroll-explode";
import { watchWaitlist } from "./waitlist";

/** Where the 4:3 cut applies: on a portrait screen the footage stands under the headline, not behind it. */
const PORTRAIT = "(max-aspect-ratio: 1/1)";

/**
 * The banner: a twelve-second loop of the simulator in use, with the page's headline on it. The loop
 * plays without sound while it is on screen, and pauses while the waitlist form is open over it. On
 * reduced motion, data saver or no JavaScript it downloads nothing and stays its poster, which the
 * stylesheet draws behind the video. The button stops and starts it, since moving content needs a way to
 * stop.
 */
export function HeroVideo({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLVideoElement>(null);
  const held = useRef(false);
  const seen = useRef(false);
  const covered = useRef(false);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    // React does not render the muted attribute, and a browser will not autoplay a video with sound.
    video.muted = true;
    setReady(true);
    // Still by choice: the button can start it, and nothing is fetched before then.
    held.current = wantsStill();

    // It plays while it is on screen, the person has not stopped it, and the form is not open over it.
    const sync = () => {
      if (seen.current && !held.current && !covered.current) void video.play().catch(() => {});
      else video.pause();
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        seen.current = entry.isIntersecting;
        sync();
      },
      { threshold: 0.2 },
    );
    observer.observe(video);
    const unwatch = watchWaitlist((open) => {
      covered.current = open;
      sync();
    });
    return () => {
      observer.disconnect();
      unwatch();
    };
  }, []);

  const toggle = () => {
    const video = ref.current;
    if (!video) return;
    held.current = !video.paused;
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  };

  return (
    <section className="banner">
      <div className="banner-panel">
        <div className="banner-copy">{children}</div>
        <div className="banner-media">
          <video
            ref={ref}
            muted
            loop
            playsInline
            preload="none"
            width={1920}
            height={1080}
            aria-label={label}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
          >
            <source media={PORTRAIT} src="/video/hero-phone.mp4" type="video/mp4" />
            <source src="/video/hero.mp4" type="video/mp4" />
          </video>
          {ready && (
            <button
              type="button"
              className="banner-pause"
              aria-label={playing ? "Pause the video" : "Play the video"}
              onClick={toggle}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
                {playing ? <path d="M4 3h3v10H4zM9 3h3v10H9z" /> : <path d="M5 3l8 5-8 5z" />}
              </svg>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
