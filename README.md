# **Community Bloom**

Bubble AI Prompt — Copy and paste this entire block

A crowdfunding platform for Black and POC-owned campaigns where creators can raise money for personal, business, and community causes, and donors can discover and support verified POC-owned fundraisers.

Users and roles: There are two types of users: Creators and Donors. Creators can sign up, create a campaign with a title, description, photo, funding goal, and category. Donors can sign up or donate as a guest, browse campaigns, and make a donation to any campaign.

Campaign categories: Business, Medical, Community, Education, Creative, Emergency, Housing, Family.

POC Verification badge: When a Creator sets up their profile, they can check a box that says "I am a Black or POC-owned campaign." This grants their campaigns a visible "POC-Owned" badge displayed on their campaign card and campaign page. Donors can filter the campaign discovery page to show only POC-verified campaigns.

Key pages to build:

Homepage — hero section with a tagline, a grid of featured campaigns showing title, photo, funding progress bar, percent funded, and a Donate button. Filter buttons at the top to show All Campaigns or POC-Verified Only.

Campaign page — full campaign details, photo, description, funding progress bar, total raised, donor count, a donation input field, and a Donate button that collects the donor's name, email, and amount.

Creator dashboard — after login, creators see their active campaigns, total raised, donor count, and a button to create a new campaign or edit existing ones.

Create campaign page — a form for title, description, goal amount, category dropdown, photo upload, and the POC-owned checkbox.

Sign up and login pages for both Creators and Donors.

Payments: Integrate PayPal checkout on the donation button. When a donor clicks Donate, they enter their amount and are taken to PayPal to complete payment. After payment, the campaign's total raised updates automatically.

Design style: Warm, welcoming, and community-focused. Use deep green and warm gold as the primary colors. Clean card layouts. Bold campaign photos. The POC-Owned badge should be a small gold tag visible on every verified campaign card. Mobile-responsive.

Database fields to create:

User: name, email, password, role (Creator or Donor), is_poc_verified (yes/no)

Campaign: title, description, goal_amount, amount_raised, category, photo, creator (linked to User), is_poc_verified (yes/no), donor_count

Donation: amount, donor_name, donor_email, campaign (linked to Campaign), date

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/da92da4b-23fb-4b13-b8fe-ba9f956acb11).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
