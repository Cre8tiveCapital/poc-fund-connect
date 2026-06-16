import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ArrowRight, Heart, Users, Shield, TrendingUp } from "lucide-react";

export function HeroSection() {
  return (
    <section className="relative overflow-hidden bg-background px-4 py-20 sm:px-6 sm:py-28">
      <div className="absolute inset-0 bg-gradient-to-br from-warm-1/50 via-background to-background" />
      <div className="relative mx-auto max-w-5xl text-center">
        <div className="inline-flex items-center gap-2 rounded-full border bg-secondary/50 px-4 py-1.5 text-sm font-medium text-secondary-foreground">
          <Heart className="h-4 w-4 fill-accent text-accent" />
          Crowdfunding for Black & POC-owned campaigns
        </div>
        <h1 className="mt-6 text-4xl font-bold leading-tight tracking-tight text-foreground sm:text-5xl lg:text-6xl">
          Fund dreams. <br className="sm:hidden" />
          <span className="text-primary">Build community.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
          Every campaign here has someone in their corner. Browse verified Black
          and POC-owned fundraisers and back the ones that move you. Start a
          fundraiser or cosign verified community campaigns.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link to="/browse">
            <Button size="lg" className="gap-2 bg-primary text-primary-foreground hover:bg-primary/90">
              Browse Campaigns <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
          <Link to="/create-campaign">
            <Button size="lg" variant="outline" className="gap-2">
              Start a Campaign <TrendingUp className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </div>
    </section>
  );
}

export function StatsSection() {
  return (
    <section className="border-y bg-secondary/30 px-4 py-12 sm:px-6">
      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-8 sm:grid-cols-3">
        {[
          { icon: Users, label: "Active Campaigns", value: "200+" },
          { icon: Heart, label: "Community Donors", value: "5,000+" },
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
