import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { Container, Eyebrow, ArrowIcon } from "@/components/ui";
import { alternates } from "@/lib/seo";

export const metadata: Metadata = {
  alternates: alternates("/play/"),
  title: "Play",
  description:
    "Browser versions of my side projects — Shiverwing, the Flappy-Bird game from my ESP32 badge, a Sokoban puzzle, a 3D chainmaille chain designer, Usable Hour, a head-camera game, a camera-calibration game, and a stereo microscope bench. Because people are people.",
};

type Game = {
  slug: string;
  title: string;
  tag: string;
  image: string;
  blurb: string;
  cta?: string;
  /** Static page served from public/ (a plain <a>, not a Next route). */
  href?: string;
  pixelated?: boolean;
};

const games: Game[] = [
  {
    slug: "shiverwing",
    title: "Shiverwing",
    tag: "Arcade",
    image: "/games/shiverwing/preview.png",
    pixelated: true,
    blurb:
      "The Flappy-Bird game I built into an ESP32 hardware badge — driving an 8080-interface LCD at 60fps. The real thing, ported pixel-for-pixel to your browser.",
  },
  {
    slug: "freezing-fortress",
    title: "Freezing Fortress",
    tag: "Puzzle · LED",
    image: "/games/ff-preview.png",
    pixelated: true,
    blurb:
      "My 14×10 addressable-LED Sokoban, featuring Shiverwing. Push every ice cube into a fire pit. The real LED colours and animations, with 100 of the original levels.",
  },
  {
    slug: "chain-designer",
    title: "Chain Designer",
    tag: "Jewellery · 3D",
    image: "/games/chain-designer-preview.jpg",
    href: "/play/chain-designer/",
    cta: "Design a chain",
    blurb:
      "Design a chainmaille chain and turn it in 3D, up close, at full length or on a neck. Pick from nine weaves, eight metals, a length and a clasp. It works out the wire, ring size, ring count and weight, and the link saves the design.",
  },
  {
    slug: "usable-hour",
    title: "Usable Hour",
    tag: "Game · Phone",
    image: "/games/usable-hour-preview.jpg",
    href: "/play/usable-hour/",
    blurb:
      "Wear a head camera, do the job, and see how much of your footage a reviewer would keep. Household jobs, played on your phone or desktop. English and 中文.",
  },
  {
    slug: "calibrate-that-camera",
    title: "Calibrate That Camera!",
    tag: "Beta · Camera",
    image: "/games/calibrate-that-camera-preview.jpg",
    href: "/play/calibrate-that-camera/",
    blurb:
      "Move a camera rig around a calibration board, fill every lens, then find out whether the calibration is any good. Hand and robot modes, 2 to 6 lenses. Beta.",
  },
  {
    slug: "stereo-microscope",
    title: "Stereo Microscope Bench",
    tag: "Jewellery · Optics · 3D",
    image: "/games/stereo-microscope-preview.jpg",
    href: "/play/stereo-microscope/",
    cta: "Try the bench",
    blurb:
      "A DIY digital stereo microscope for jewellery torch soldering, viewed in a VR headset. Swap objectives, camera lenses and apertures, move the chain, and watch both camera views and the depth of field change live.",
  },
];

const cardClass =
  "group overflow-hidden rounded-2xl border border-line bg-white shadow-card transition hover:border-accent/40";

/** Next routes use <Link>; static pages under public/ need a plain <a> (full page load). */
function Card({
  href,
  staticPage,
  children,
}: {
  href: string;
  staticPage: boolean;
  children: React.ReactNode;
}) {
  return staticPage ? (
    <a href={href} className={cardClass}>
      {children}
    </a>
  ) : (
    <Link href={href} className={cardClass}>
      {children}
    </Link>
  );
}

export default function PlayPage() {
  return (
    <>
      <section className="border-b border-line bg-mist py-16 sm:py-20">
        <Container>
          <Eyebrow>Play</Eyebrow>
          <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
            My side projects, in your browser.
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-slate">
            I build little games and tools for fun — the same curiosity I bring to
            clients&apos; hardware. Here are a few you can use right now. No downloads,
            no sign-up.
          </p>
        </Container>
      </section>

      <section className="py-16 sm:py-20">
        <Container>
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {games.map((game) => (
              <Card
                key={game.slug}
                href={game.href ?? `/play/${game.slug}`}
                staticPage={Boolean(game.href)}
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-ink">
                  <Image
                    src={game.image}
                    alt={game.title}
                    width={800}
                    height={600}
                    sizes="(max-width: 640px) 100vw, 50vw"
                    className={
                      game.pixelated
                        ? "h-full w-full object-contain p-4 transition group-hover:scale-[1.03]"
                        : "h-full w-full object-cover transition group-hover:scale-[1.03]"
                    }
                    style={game.pixelated ? { imageRendering: "pixelated" } : undefined}
                  />
                </div>
                <div className="p-7">
                  <span className="font-mono text-xs uppercase tracking-wide text-accent">
                    {game.tag}
                  </span>
                  <h2 className="mt-2 text-xl font-semibold tracking-tight group-hover:text-accent">
                    {game.title}
                  </h2>
                  <p className="mt-2 leading-relaxed text-slate">{game.blurb}</p>
                  <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-accent">
                    {game.cta ?? "Play"} <ArrowIcon className="transition group-hover:translate-x-0.5" />
                  </span>
                </div>
              </Card>
            ))}
          </div>
        </Container>
      </section>
    </>
  );
}
