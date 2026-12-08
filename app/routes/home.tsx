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
          <p>
            Veridien is building an AI-enabled laparoscopic trainer that works with our custom
            hydrogel tissue models.
          </p>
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
