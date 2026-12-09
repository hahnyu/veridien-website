import { type ReactNode, useEffect, useRef } from "react";
import { wantsStill } from "./scroll-explode";
import { watchWaitlist } from "./waitlist";

/** Where the 4:3 cut applies: on an upright screen the footage is the top of the panel, not behind the headline. */
const PORTRAIT = "(max-aspect-ratio: 1/1)";

/**
 * The banner: a twelve-second loop of the simulator in use, with the page's headline on it. The loop
 * plays without sound while it is on screen, and pauses while the waitlist form is open over it. It has
 * no controls. On reduced motion, data saver or no JavaScript it downloads nothing and stays its poster,
 * which the stylesheet draws behind the video.
 */
export function HeroVideo({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    // React does not render the muted attribute, and a browser will not autoplay a video with sound.
    video.muted = true;
    // Still by the person's own setting: nothing is fetched and nothing moves.
    if (wantsStill()) return;

    let seen = false;
    let covered = false;
    // It plays while it is on screen and the form is not open over it.
    const sync = () => {
      if (seen && !covered) void video.play().catch(() => {});
      else video.pause();
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        seen = entry.isIntersecting;
        sync();
      },
      { threshold: 0.2 },
    );
    observer.observe(video);
    const unwatch = watchWaitlist((open) => {
      covered = open;
      sync();
    });
    // Where a browser holds autoplay back (a phone saving power), the first tap or key press starts it.
    const nudge = () => {
      if (video.paused) sync();
    };
    const gestures = ["click", "touchend", "keydown"] as const;
    for (const name of gestures) document.addEventListener(name, nudge, { passive: true });
    return () => {
      observer.disconnect();
      unwatch();
      for (const name of gestures) document.removeEventListener(name, nudge);
    };
  }, []);

  return (
    <section className="banner">
      <div className="banner-panel">
        <div className="banner-copy">{children}</div>
        <div className="banner-media">
          <video ref={ref} muted loop playsInline preload="none" width={1920} height={1080} aria-label={label}>
            <source media={PORTRAIT} src="/video/hero-phone.mp4" type="video/mp4" />
            <source src="/video/hero.mp4" type="video/mp4" />
          </video>
        </div>
      </div>
    </section>
  );
}
