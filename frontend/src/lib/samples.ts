export interface SampleRequest {
  id: string;
  title: string;
  tag: string;
  description: string;
  isDesignWork: boolean;
  text: string;
  suggestedFollowUp?: string;
}

export const SAMPLE_REQUESTS: SampleRequest[] = [
  {
    id: "sample_modern_web",
    title: "Build a modern website quickly",
    tag: "One line",
    description: "Almost nothing is settled, so there is a lot to ask.",
    isDesignWork: true,
    text: "Build a modern website quickly",
    suggestedFollowUp:
      "Thanks for asking! We need 5 pages: Home, Services, Pricing, About, Contact. Maybe payments later. Dr. Nair will approve milestones and we'll send photos by Tuesday. Hoping to launch before the end of next month.",
  },
  {
    id: "sample_clinic_traps",
    title: "Dental clinic website",
    tag: "Changed their mind",
    description: "Two answers for the pages, a launch date that cannot work, and one thing they do not want.",
    isDesignWork: true,
    text: [
      "Hi, we need a clean clinic website for local families looking for appointments.",
      "5 pages should be fine — actually maybe make it 8 pages with a gallery.",
      "We don't need online booking right now, just a contact form and WhatsApp button.",
      "Looking for something modern, like Practo, and budget is around ₹45,000.",
      "Can we launch next week? We're waiting on photos next month from the photographer.",
    ].join("\n"),
    suggestedFollowUp:
      "Call summary: Confirmed 5 pages (8 was a wish). Launch is end of next month once photos arrive. We already have a domain on GoDaddy. Done when live on our domain and tested on mobile.",
  },
  {
    id: "sample_shop_thread",
    title: "Handmade mug shop",
    tag: "Long email",
    description: "Most points are settled. Only a few are left to ask.",
    isDesignWork: true,
    text: [
      "We want an online store for handmade mugs and tableware with direct orders.",
      "Need product catalogue, checkout, and UPI and cards for payment.",
      "We do not need a blog or user login.",
      "Budget is ₹80,000 and launch 20 Jan. Hosting on Vercel, I already have a domain on Cloudflare.",
      "Visual style should feel warm editorial and polished.",
      "Maya will handle final approval. Done when test orders work and mobile checkout is smooth.",
    ].join("\n"),
    suggestedFollowUp:
      "Also please confirm shipping: pan-India shipping takes 5–7 days, flat ₹120 below ₹1,500. We will supply all product photos by 5 Jan.",
  },
];
