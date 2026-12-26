import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { Logo } from "@/components/Logo";
import SiteFooter from "@/components/SiteFooter";
import { Blocks } from "@/components/Words";
import BayPlan from "./BayPlan";
import DolphinsDrawing from "./DolphinsDrawing";
import GuideImage from "./GuideImage";
import { TocAside, TocBar } from "./GuideToc";
import {
  CONTENTS,
  GUIDE_CONCEPT,
  GUIDE_COVER_CAPTION,
  GUIDE_DESCRIPTION,
  GUIDE_LEAD,
  GUIDE_SEASONS,
  GUIDE_VISIT,
  LIFE,
  SEASON_AFLOAT,
  SEASON_DRIFT,
  SEASON_LIGHT,
  SEASON_SUNS,
  SEASONS_CHAPTER,
  SEASONS_INTRO,
  SETTING,
  SETTING_CAPTION,
  SKY,
  WATER,
  WATER_PHOTO,
  WINDS,
  type GuideChapter,
  type GuideEntry,
  type GuidePhoto,
} from "./guide";
import GullsDrawing from "./GullsDrawing";
import NightSky from "./NightSky";
import Panorama from "./Panorama";
import ShimmerDrawing from "./ShimmerDrawing";
import WavesDrawing from "./WavesDrawing";
import Weathers from "./Weathers";
import hero from "./photos/hero.webp";

const title = "About DeepFocus: a field guide to its ocean";
const description = GUIDE_DESCRIPTION;

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: "article", url: "/about" },
  twitter: { card: "summary_large_image", title, description },
  alternates: { canonical: "/about", types: { "text/markdown": "/about/llms.txt" } },
};

// The page's measures: the gutter; the text's column; and the pictures and
// drawings, a little wider, centered on it. Large screens keep the contents in
// the right margin, outside both.
const GUTTER = "px-5 sm:px-10";
const BODY = "mx-auto w-full max-w-[45rem]";
const WIDE = "mx-auto w-full max-w-[52rem]";
// Below medium screens pictures, drawings and tables run edge to edge; their captions keep the gutter.
const BLEED = "-mx-5 sm:-mx-10 md:mx-0";
const CAPTION_GUTTER = "px-5 sm:px-10 md:px-0";
// Anchors land below the sticky bar, or a little below the top where the contents sit aside.
const ANCHOR = "scroll-mt-20 xl:scroll-mt-10";

function Caption({ children }: { children: ReactNode }) {
  return (
    <figcaption className={`${CAPTION_GUTTER} mx-auto mt-4 max-w-[60ch] text-center text-[0.8125rem] font-light leading-relaxed text-white/60`}>
      {children}
    </figcaption>
  );
}

/** A picture from the scene, square-cornered, coming into focus as it loads, with its caption. */
function Plate({ photo, sizes, aspect = "aspect-[16/10]" }: { photo: GuidePhoto; sizes: string; aspect?: string }) {
  return (
    <figure className={`${BLEED}`}>
      <div className={`relative overflow-hidden bg-white/5 ${aspect}`}>
        <GuideImage src={photo.src} alt={photo.alt} fill sizes={sizes} placeholder="blur" className="object-cover" />
      </div>
      <Caption>{photo.caption}</Caption>
    </figure>
  );
}

/** A drawing or a table, edge to edge below medium screens. */
function Block({ caption, children }: { caption?: string; children: ReactNode }) {
  return (
    <figure className={BLEED}>
      {children}
      {caption ? <Caption>{caption}</Caption> : null}
    </figure>
  );
}

const WIDE_SIZES = "(min-width: 896px) 832px, 100vw";

/** A season's picture for each of the four, side by side: two by two on a phone. */
function Four({ photos }: { photos: GuidePhoto[] }) {
  return (
    <div className={`${BLEED} grid grid-cols-2 gap-1 md:grid-cols-4 md:gap-3`}>
      {photos.map((photo) => (
        <figure key={photo.caption}>
          <div className="relative aspect-[4/5] overflow-hidden bg-white/5">
            <GuideImage
              src={photo.src}
              alt={photo.alt}
              fill
              sizes="(min-width: 896px) 200px, (min-width: 768px) 25vw, 50vw"
              placeholder="blur"
              className="object-cover"
            />
          </div>
          <figcaption className="mt-3 mb-2 text-center text-[0.8125rem] font-light text-white/60">{photo.caption}</figcaption>
        </figure>
      ))}
    </div>
  );
}

/**
 * An entry: its name, then its story and where or when to look, in the text's
 * column; then, wider, its picture, drawing or table.
 */
function Entry({ entry, children }: { entry: GuideEntry; children?: ReactNode }) {
  return (
    <article id={entry.id} aria-labelledby={`${entry.id}-name`} className={`${ANCHOR} pt-12 sm:pt-14`}>
      <div className={BODY}>
        <h3 id={`${entry.id}-name`} className="text-[1.375rem] font-normal leading-snug tracking-[-0.015em]">
          {entry.name}
        </h3>
        <p className="mt-3 text-[1.0625rem] font-light leading-relaxed text-white/80">{entry.story}</p>
        <p className="mt-3 text-[0.875rem] font-light leading-relaxed text-white/60">{entry.look}</p>
      </div>
      {entry.photo || children ? (
        <div className={`${WIDE} mt-8 flex flex-col gap-12 sm:mt-10`}>
          {entry.photo ? <Plate photo={entry.photo} sizes={WIDE_SIZES} /> : null}
          {children}
        </div>
      ) : null}
    </article>
  );
}

/** A chapter opens on a line like the horizon, its title under it, and a few words. */
function Chapter({ chapter, children }: { chapter: Pick<GuideChapter, "id" | "title" | "intro">; children: ReactNode }) {
  return (
    <section id={chapter.id} aria-labelledby={`${chapter.id}-title`} className={`${ANCHOR} pt-[clamp(5rem,11vw,9rem)]`}>
      <header className={BODY}>
        <h2
          id={`${chapter.id}-title`}
          className="rule-t rule-strong pt-6 text-[clamp(2.25rem,6vw,4.25rem)] font-normal leading-[1] tracking-[-0.04em]"
        >
          {chapter.title}
        </h2>
        <p className="mt-6 text-[1.0625rem] font-light leading-relaxed text-white/70">{chapter.intro}</p>
      </header>
      {children}
    </section>
  );
}

/**
 * The About page: first what DeepFocus is (a fictional product) and who made it, then
 * a field guide to the ocean behind it, in five chapters (the setting, the water, life
 * on the water, the sky, the seasons). The setting, the waves, the dolphins, the gulls,
 * the night sky and the heat shimmer are drawn; the weathers are a table that changes
 * its picture; the pictures are taken in the scene and captioned. For agents, the same
 * as Markdown: /about/llms.txt.
 */
export default function AboutPage() {
  return (
    <div className="field-guide min-h-dvh min-w-[320px] bg-ink text-text">
      <header className="relative isolate flex min-h-[max(450px,min(100svh,56rem))] flex-col overflow-hidden">
        <GuideImage
          src={hero}
          alt="A tall sea stack in silhouette against a rose and violet sunset, the sun's disc touching the sea, the promontory beyond"
          fill
          sizes="100vw"
          placeholder="blur"
          loading="eager"
          fetchPriority="high"
          className="-z-10 object-cover object-[24%_80%] sm:object-[50%_80%]"
        />
        <div className="absolute inset-0 -z-10 bg-linear-to-b from-ink/55 via-transparent via-35% to-ink" />
        <nav className={`${GUTTER} py-5 sm:py-8`} aria-label="Site">
          <div className={WIDE}>
            <Link href="/" className="inline-flex items-center gap-2.5 rounded-sm text-[1.0625rem] font-normal tracking-[-0.01em]">
              <Logo className="h-7 w-7 text-accent" />
              DeepFocus
            </Link>
          </div>
        </nav>
        <div className={`${GUTTER} mt-auto pb-10 sm:pb-14`}>
          <hgroup className={`${WIDE} md:grid md:grid-cols-12 md:gap-x-8`}>
            <h1 className="rule-b rule-strong pb-8 text-[clamp(2.75rem,min(8.5vw,13svh),6.5rem)] font-normal leading-[0.9] tracking-[-0.05em] md:col-span-12">
              <span className="block">The DeepFocus</span> <span className="block">ocean</span>
              <span className="sr-only">: about DeepFocus, and a field guide</span>
            </h1>
            <p className="max-w-[30ch] pt-5 text-lg font-light leading-snug sm:text-xl md:col-span-6">{GUIDE_LEAD}</p>
            <p className="pt-4 text-[0.8125rem] font-light leading-relaxed text-white/60 md:col-span-5 md:col-start-8 md:pt-5 md:text-right">
              {GUIDE_COVER_CAPTION}
            </p>
          </hgroup>
        </div>
      </header>

      <TocBar chapters={CONTENTS} />

      <div className={`${GUTTER} xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,52rem)_minmax(0,1fr)] xl:gap-x-10 max-w-350 mx-auto`}>
        <main className="min-w-0 xl:col-start-2">
          <div className={`${BODY} pt-[clamp(4rem,9vw,7rem)]`}>
            <div className="[&>div]:mt-0 [&_p]:text-[clamp(1.25rem,2.4vw,1.5rem)] [&_p]:font-extralight [&_p]:leading-snug [&_p]:text-white/85">
              <Blocks blocks={[GUIDE_CONCEPT]} />
            </div>
            <p className="mt-6 text-[1.0625rem] font-light leading-relaxed text-white/70">{GUIDE_VISIT}</p>
          </div>

          <Chapter chapter={SETTING}>
            <div className={`${WIDE} mt-10 sm:mt-12`}>
              <Block caption={SETTING_CAPTION}>
                <div className="mx-auto md:max-w-[44rem]">
                  <BayPlan titleId="bay-plan-title" />
                </div>
              </Block>
            </div>
            {SETTING.entries.map((entry) => (
              <Entry key={entry.id} entry={entry} />
            ))}
          </Chapter>

          <Chapter chapter={WATER}>
            <div className={`${WIDE} mt-10 sm:mt-12`}>
              <Plate photo={WATER_PHOTO} sizes={WIDE_SIZES} />
            </div>
            {WATER.entries.map((entry) => (
              <Entry key={entry.id} entry={entry}>
                {entry.id === "waves" ? (
                  <Block caption={entry.figure}>
                    <WavesDrawing titleId="waves-drawing-title" />
                  </Block>
                ) : null}
                {entry.id === "wind" ? (
                  <div className={`${BLEED} grid gap-1 sm:grid-cols-2 md:gap-3`}>
                    {WINDS.map((photo) => (
                      <figure key={photo.caption}>
                        <div className="relative aspect-[4/3] overflow-hidden bg-white/5">
                          <GuideImage src={photo.src} alt={photo.alt} fill sizes="(min-width: 896px) 410px, (min-width: 640px) 50vw, 100vw" placeholder="blur" className="object-cover" />
                        </div>
                        <figcaption className="mt-3 mb-2 text-center text-[0.8125rem] font-light text-white/60">{photo.caption}</figcaption>
                      </figure>
                    ))}
                  </div>
                ) : null}
              </Entry>
            ))}
          </Chapter>

          <Chapter chapter={LIFE}>
            {LIFE.entries.map((entry) => (
              <Entry key={entry.id} entry={entry}>
                <Block caption={entry.figure}>
                  {entry.id === "dolphins" ? <DolphinsDrawing titleId="dolphins-drawing-title" /> : <GullsDrawing titleId="gulls-drawing-title" />}
                </Block>
              </Entry>
            ))}
          </Chapter>

          <Chapter chapter={SKY}>
            {SKY.entries.map((entry) => (
              <Entry key={entry.id} entry={entry}>
                {entry.id === "weather" ? <Weathers /> : null}
                {entry.id === "night-sky" ? (
                  <Block caption={entry.figure}>
                    <Panorama label="The night sky all the way round; scroll sideways to pan" minWidth="min-w-[58rem]">
                      <NightSky titleId="night-sky-title" />
                    </Panorama>
                  </Block>
                ) : null}
              </Entry>
            ))}
          </Chapter>

          <Chapter chapter={{ ...SEASONS_CHAPTER, intro: SEASONS_INTRO }}>
            <Entry entry={SEASON_LIGHT}>
              <Four photos={SEASON_SUNS} />
            </Entry>
            <Entry entry={SEASON_AFLOAT}>
              <Four photos={SEASON_DRIFT} />
            </Entry>

            {GUIDE_SEASONS.map((season) => {
              const shimmer = season.entries.find((entry) => entry.id === "heat-shimmer");
              return (
                <section key={season.id} id={season.id} aria-labelledby={`${season.id}-title`} className={`${ANCHOR} pt-14 sm:pt-16`}>
                  <div className={BODY}>
                    <h3 id={`${season.id}-title`} className="text-[1.75rem] font-normal tracking-[-0.025em]">
                      {season.title}
                    </h3>
                    <dl className="mt-2 flex flex-col">
                      {season.entries.map((entry) => (
                        <Fragment key={entry.id}>
                          <dt id={entry.id} className={`${ANCHOR} pt-6 text-[1.0625rem] font-normal`}>
                            {entry.name}
                          </dt>
                          <dd className="mt-1.5 text-[1rem] font-light leading-relaxed text-white/75">{entry.story}</dd>
                          <dd className="mt-2 text-[0.8125rem] font-light text-white/60">{entry.look}</dd>
                        </Fragment>
                      ))}
                    </dl>
                  </div>
                  {season.photos.length > 0 || shimmer ? (
                    <div className={`${WIDE} mt-10 flex flex-col gap-12`}>
                      {season.photos.map((photo) => (
                        <Plate key={photo.caption} photo={photo} sizes={WIDE_SIZES} />
                      ))}
                      {shimmer ? (
                        <Block caption={shimmer.figure}>
                          <ShimmerDrawing titleId="shimmer-drawing-title" />
                        </Block>
                      ) : null}
                    </div>
                  ) : null}
                </section>
              );
            })}
          </Chapter>

        </main>

        <div className="hidden pt-[clamp(4rem,9vw,7rem)] xl:col-start-3 xl:block">
          <TocAside chapters={CONTENTS} />
        </div>
      </div>

      <div className={`${GUTTER} mt-[clamp(5rem,11vw,9rem)]`}>
        <SiteFooter current="/about" agents="/about/llms.txt" className={`${WIDE} py-5 text-white/70 sm:py-8`} />
      </div>
    </div>
  );
}
