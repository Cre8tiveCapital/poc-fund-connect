import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ArrowRight, Crown, Heart, Users, Shield } from "lucide-react";

export function HeroSection() {
  return (
    <section className="relative overflow-hidden bg-background px-4 py-20 sm:px-6 sm:py-28">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,oklch(0.74_0.13_185/0.18),transparent_60%)]" />
      <div className="relative mx-auto max-w-5xl text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-4 py-1.5 text-sm font-medium text-primary">
          <Crown className="h-4 w-4" />
          Crowdfunding built for Black & POC communities
        </div>
        <h1 className="mt-6 text-4xl font-bold leading-[1.05] tracking-tight text-foreground sm:text-5xl lg:text-6xl">
          The cosign was always there. <br className="hidden sm:block" />
          <span className="text-primary">Now it has a platform.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
          Every campaign here has someone in their corner. Browse verified Black
          and POC-owned fundraisers and back the ones that move you.
        </p>
        <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link to="/create-campaign">
            <Button
              size="lg"
              className="gap-2 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              Start a Fundraiser for People to Cosign
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
          <Link to="/browse">
            <Button
              size="lg"
              variant="outline"
              className="gap-2 border-primary/40 text-foreground hover:bg-primary/10 hover:text-foreground"
            >
              Cosign Verified Community Campaigns
              <Crown className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </div>
    </section>
  );
}

export function StatsSection() {
  return (
    <section className="border-y border-border/60 bg-secondary/30 px-4 py-12 sm:px-6">
      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-8 sm:grid-cols-3">
        {[
          { icon: Users, label: "Active Campaigns", value: "200+" },
          { icon: Heart, label: "Community Cosigns", value: "5,000+" },
          { icon: Shield, label: "Verified POC-Owned", value: "100%" },
        ].map((stat) => (
          <div key={stat.label} className="flex flex-col items-center text-center">
            <stat.icon className="h-8 w-8 text-primary" />
            <p className="mt-2 text-2xl font-bold text-foreground">{stat.value}</p>
            <p className="text-sm text-muted-foreground">{stat.label}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
