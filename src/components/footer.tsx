import { Link } from "@tanstack/react-router";
import { CrownLogo } from "@/components/crown-logo";

export function Footer() {
  return (
    <footer className="mt-auto border-t border-border/60 bg-background">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Link to="/" className="inline-flex min-h-11 items-center gap-2 text-lg font-semibold tracking-tight">
              <span className="text-primary"><CrownLogo className="h-6 w-6" /></span>
              <span>Cosign</span>
            </Link>
            <p className="mt-3 text-sm text-muted-foreground">
              Built for the community. Every donation is a public cosign of Black and POC-owned campaigns. thecosign.app
            </p>
          </div>
          <div>
            <h4 className="font-semibold">Platform</h4>
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              <li><Link to="/browse" className="inline-flex min-h-11 items-center py-1 transition-colors hover:text-foreground">Browse Campaigns</Link></li>
              <li><Link to="/create-campaign" className="inline-flex min-h-11 items-center py-1 transition-colors hover:text-foreground">Start a Campaign</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold">Community</h4>
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              <li><Link to="/about" className="inline-flex min-h-11 items-center py-1 transition-colors hover:text-foreground">About Us</Link></li>
              <li><Link to="/poc-verification" className="inline-flex min-h-11 items-center py-1 transition-colors hover:text-foreground">POC Verification</Link></li>
              <li><Link to="/trust-and-safety" className="inline-flex min-h-11 items-center py-1 transition-colors hover:text-foreground">Trust & Safety</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold">Support</h4>
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              <li><Link to="/help" className="inline-flex min-h-11 items-center py-1 transition-colors hover:text-foreground">Help Center</Link></li>
              <li><Link to="/contact" className="inline-flex min-h-11 items-center py-1 transition-colors hover:text-foreground">Contact</Link></li>
              <li><Link to="/support-cosign" className="inline-flex min-h-11 items-center py-1 transition-colors hover:text-foreground">Support Cosign</Link></li>
              <li><Link to="/terms" className="inline-flex min-h-11 items-center py-1 transition-colors hover:text-foreground">Terms of Service</Link></li>
            </ul>
          </div>
        </div>
        <div className="mt-10 border-t pt-6 text-center text-sm text-muted-foreground">
          &copy; {new Date().getFullYear()} Cosign · thecosign.app · Built for the community.
        </div>
      </div>
    </footer>
  );
}
