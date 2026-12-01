import DropText from "./DropText";
import HeroScenes from "./HeroScenes";
import RotatingWord from "./RotatingWord";

export default function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div className="absolute inset-0 -z-30 bg-[#fbfcfe]" />
      <div
        className="pointer-events-none absolute inset-0 -z-20"
        style={{
          backgroundImage:
            "radial-gradient(60% 50% at 50% -10%, rgba(21,73,137,0.09), transparent 60%)",
        }}
      />
      <div className="pointer-events-none absolute left-1/2 top-0 -z-20 h-[380px] w-[640px] -translate-x-1/2 rounded-full bg-secondary/10 opacity-40 blur-3xl" />
      <div className="bg-dot-grid mask-radial-fade animate-dot-drift pointer-events-none absolute inset-0 -z-10 opacity-60" />

      <div className="pointer-events-none absolute left-[6%] top-[18%] -z-10 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
      <div className="pointer-events-none absolute bottom-[10%] right-[6%] -z-10 h-48 w-48 rounded-full bg-accent/15 blur-3xl" />

      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-6 py-12 lg:grid-cols-2 lg:pb-20 lg:pt-12">
        <div>
          <DropText
            eager
            as="h1"
            className="text-4xl font-medium leading-tight tracking-tight text-heading sm:text-5xl lg:text-[3.25rem]"
            segments={[
              { text: "The Agentic AI Platform." },
              { br: true },
              { text: "Built for" },
              {
                node: (
                  <RotatingWord
                    words={["Support", "Sales", "Agents"]}
                    className="grad-word"
                  />
                ),
              },
            ]}
          />

          <p className="mt-6 max-w-xl text-base text-muted-foreground sm:text-lg">
            The agentic AI platform built for sales, support, and everywhere
            your customers reach out. Send bulk SMS, WhatsApp, and RCS
            campaigns, unify every conversation in one omnichannel inbox, and
            let AI chatbots, agents, and voice handle the rest — all
            connected to the apps you already use.
          </p>

          <div className="mt-8 flex flex-wrap gap-3 sm:gap-4">
            <a
              href="/signup/"
              className="group rounded-full bg-gradient-brand p-[1.5px] shadow-lg shadow-primary/20 transition hover:shadow-xl hover:shadow-secondary/25"
            >
              {/* Fill stays white on hover — the lift comes from the outer
                  anchor's shadow, not a background swap. */}
              <span className="flex items-center justify-center rounded-full bg-white px-4 py-2.5 text-[13px] font-semibold sm:px-6 sm:py-3 sm:text-sm">
                <span className="grad-word">
                  Create Free Trial Account
                </span>
              </span>
            </a>
            <a
              href="/contact-us/"
              className="rounded-full border-2 border-border bg-white px-4 py-2.5 text-[13px] font-semibold text-foreground transition hover:border-primary hover:text-primary sm:px-6 sm:py-3 sm:text-sm"
            >
              Book a demo
            </a>
          </div>
        </div>

        <HeroScenes />
      </div>
    </section>
  );
}
