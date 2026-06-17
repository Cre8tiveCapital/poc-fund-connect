import { Link } from "@tanstack/react-router";
import { CrownLogo } from "@/components/crown-logo";

export function Footer() {
  return (
    <footer className="mt-auto border-t border-border/60 bg-background">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Link to="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <span className="text-primary"><CrownLogo className="h-6 w-6" /></span>
              <span>Cosign</span>
            </Link>
            <p className="mt-3 text-sm text-muted-foreground">
              Built for the community. Every donation is a public cosign of Black and POC-owned campaigns. cosign.me
            </p>
          </div>
          <div>
            <h4 className="font-semibold">Platform</h4>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              <li><Link to="/browse" className="hover:text-foreground">Browse Campaigns</Link></li>
              <li><Link to="/create-campaign" className="hover:text-foreground">Start a Campaign</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold">Community</h4>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              <li>About Us</li>
              <li>POC Verification</li>
              <li>Trust & Safety</li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold">Support</h4>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              <li>Help Center</li>
              <li>Contact</li>
              <li>Terms of Service</li>
            </ul>
          </div>
        </div>
        <div className="mt-10 border-t pt-6 text-center text-sm text-muted-foreground">
          &copy; {new Date().getFullYear()} Cosign · cosign.me · Built for the community.
        </div>
      </div>
    </footer>
  );
}
