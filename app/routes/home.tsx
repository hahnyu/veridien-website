import { Compare } from "../compare";
import { glideTo } from "../glide";
import { HeroVideo } from "../hero-video";
import { EMAIL, Partner, People, Research } from "../sections";
import { SiteHeader } from "../site-header";
import { openWaitlist, WaitlistDialog } from "../waitlist";
import { Walkthrough } from "../walkthrough";
import type { Route } from "./+types/home";

const DESCRIPTION =
  "Veridien is building an AI-enabled laparoscopic trainer that works with our custom hydrogel tissue models.";

const SETUP_WIDTHS = [560, 840, 1100];

export const meta: Route.MetaFunction = () => [
  { title: "Veridien" },
  { name: "description", content: DESCRIPTION },
  { property: "og:title", content: "Veridien" },
  { property: "og:description", content: DESCRIPTION },
  { property: "og:type", content: "website" },
  { property: "og:url", content: "https://veridienlabs.org/" },
  { property: "og:image", content: "https://veridienlabs.org/og-lab.jpg" },
  { property: "og:image:width", content: "1200" },
  { property: "og:image:height", content: "630" },
  {
    property: "og:image:alt",
    content:
      "Gloved hands in lab coats work instruments through the Veridien dome simulator. A laptop beside it shows the laparoscope's view of a sutured hydrogel uterus.",
  },
  { name: "twitter:card", content: "summary_large_image" },
];

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <HeroVideo label="The Veridien dome simulator in use in a dim lab: a gloved hand holds the laparoscope at the top of the dome, and a laptop beside it shows the view inside, a hydrogel uterus being operated on.">
          <h1>
            <span>Every patient is unique.</span> <span>Surgical training should be too.</span>
          </h1>
          <div className="banner-actions">
            <a className="button" href="#partner" onClick={glideTo}>
              Partner with us
            </a>
            <button className="cta" type="button" onClick={openWaitlist}>
              Join the waitlist
            </button>
          </div>
        </HeroVideo>
        <section className="section statement">
          <div className="statement-grid">
            <div className="statement-copy">
              <p className="statement-lead">
                Veridien is building an AI-enabled laparoscopic trainer that works with our custom
                hydrogel tissue models.
              </p>
              <dl className="statement-points">
                <div>
                  <dt>The trainer</dt>
                  <dd>
                    You operate through ports in the dome while three built-in cameras track your instruments
                    in <span className="nowrap">3-D</span>.
                  </dd>
                </div>
                <div>
                  <dt>The tissue models</dt>
                  <dd>You cut, cauterize and suture hydrogel organs, then swap in a new one on the same base.</dd>
                </div>
                <div>
                  <dt>The software</dt>
                  <dd>Our AI walks you through each step of the procedure and takes notes on the whole operation.</dd>
                </div>
              </dl>
            </div>
            <figure className="statement-figure">
              <img
                src="/photos/setup-840.webp"
                srcSet={SETUP_WIDTHS.map((width) => `/photos/setup-${width}.webp ${width}w`).join(", ")}
                sizes="(min-width: 900px) min(500px, 36vw), min(500px, calc(90vw - 36px))"
                width={1100}
                height={1576}
                alt="A rendering of the whole Veridien setup: a white dome with instrument ports on its base, on a height-adjustable rolling table, with two laparoscopic instruments through the ports and a screen on a stand behind it."
                loading="lazy"
                decoding="async"
              />
            </figure>
          </div>
        </section>
        <Walkthrough />
        <Compare />
        <Research />
        <People />
        <Partner />
      </main>
      <WaitlistDialog contact={EMAIL} />
    </>
  );
}
