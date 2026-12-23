import { createFileRoute } from "@tanstack/react-router";
import { MarqueeStrip } from "@/components/marquee-strip";
import { Page } from "@/components/site";
import { InstagramStrip } from "@/components/instagram-strip";
import {
  CoverCarousel,
  CustomStudioSection,
  DesignProcess,
  WorldShowcase,
  StudioProjects,
  WorldPanels,
} from "@/components/worlds";
import { styledTextProps } from "@/lib/cms-typography";
import { useContent } from "@/lib/site";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Layer & Loop — 3D Printing Studio for Space and Culture" },
      {
        name: "description",
        content:
          "A 3D printing studio with two worlds: calm lighting and living objects in Space, pop collectibles and desk culture in Culture.",
      },
      { property: "og:title", content: "Layer & Loop — Two worlds, one studio" },
      {
        property: "og:description",
        content: "Calm lighting and objects in Space. Pop collectibles and desk pieces in Culture.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const c = useContent("home");
  return (
    <Page dark>
      <div data-world-neutral hidden />
      <CoverCarousel />
      <WorldPanels dark />
      <StudioProjects />
      <CustomStudioSection />
      <DesignProcess dark />
      <MarqueeStrip
        text={c.marquee}
        speedPxPerSec={c.marqueeSpeed}
        className="border-y border-ink-line bg-ink py-4 text-ink-foreground"
        style={styledTextProps(c, "marquee").style}
      />
      <WorldShowcase
        dark
        title={c.livingTitle}
        subtitle={c.livingSubtitle}
        titleStyle={styledTextProps(c, "livingTitle").style}
        subtitleStyle={styledTextProps(c, "livingSubtitle").style}
        space={c.spaceShowcase}
        culture={c.cultureShowcase}
        spaceLabel={c.spaceLabel}
        cultureLabel={c.cultureLabel}
      />
      <InstagramStrip />
    </Page>
  );
}
