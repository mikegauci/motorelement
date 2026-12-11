import type { ContentData, ContentKey } from "./schemas";

interface DefaultFaqItem {
  question: string;
  answer: string;
  homePosition: number | null;
}

interface DefaultFaqGroup {
  slug: string;
  title: string;
  items: DefaultFaqItem[];
}

interface DefaultReview {
  authorName: string;
  rating: number;
  body: string;
  dateLabel: string;
  verified: boolean;
}

const hero: ContentData<"hero"> = {
  eyebrow: "Custom car t-shirts from your photo",
  line1: "YOUR CAR.",
  line2: "YOUR ART.",
  line3: "YOUR STYLE.",
  body: "Premium custom car apparel designed by you, powered by AI, and delivered with brute force quality. JDM-inspired, built for the street.",
  note: "Free AI illustration included",
  alt: "Custom Motor Element tee with an illustration of a red Honda NSX, made from the owner's photo",
  mobileImage: { src: "/images/gallery/t-shirt/lifestyle-nsx.jpg", width: 1024, height: 1024 },
  desktopImage: { src: "/images/hero-img2.jpg", width: 1920, height: 1068 },
};

const howItWorks: ContentData<"how_it_works"> = {
  eyebrow: "PROCESS ARCHITECTURE",
  title: "HOW IT WORKS",
  steps: [
    {
      icon: "upload",
      title: "UPLOAD",
      description:
        "Simply upload a high quality photo of your ride. Our system handles any vehicle and angle.",
    },
    {
      icon: "sparkles",
      title: "CUSTOMIZE",
      description:
        "Watch our advanced AI generate multiple design options and styles instantly. Customize and refine your design.",
    },
    {
      icon: "shirt",
      title: "WEAR",
      description:
        "Get your custom apparel shipped directly to your door! Represent your build, everywhere.",
    },
  ],
};

const trustStrip: ContentData<"trust_strip"> = {
  items: [
    { icon: "award", title: "Premium Quality", description: "DTG printed on heavyweight apparel" },
    { icon: "truck", title: "Fast Shipping", description: "Produced & shipped within days" },
    { icon: "shield-check", title: "Satisfaction Guarantee", description: "Not happy? We'll make it right" },
    { icon: "zap", title: "AI-Powered Design", description: "Unique renders in seconds" },
  ],
};

const ctaBanner: ContentData<"cta_banner"> = {
  title: "READY TO REP YOUR RIDE?",
  body: "Upload a photo of your car, let our AI work its magic, and wear your build everywhere you go.",
};

const about: ContentData<"about"> = {
  heroBrand: "MOTOR ELEMENT",
  heroLine1: "JDM CULTURE.",
  heroLine2: "UNDERGROUND SOUL.",
  heroBody:
    "Founded in 2018. Custom car apparel for people who actually drive — built by an enthusiast, for the street.",
  originEyebrow: "ORIGIN · EST. 2018",
  originTitle: "BUILT FROM THE DRIVER'S SEAT",
  originBody: [
    'Motor Element started in 2018 from a simple frustration: most "car merch" never featured your actual car. Stock silhouettes. Generic logos. Nothing that felt like the build you spent nights wrenching on.',
    "Our founder is a car enthusiast first — someone who lives the culture, not a print shop chasing trends. The goal was apparel that puts your ride front and center: JDM-inspired, street-ready, and personal enough to wear with pride.",
    "Years later, that idea still drives everything we make. Upload your car, shape the art, and take your build with you — on a tee, a hoodie, or whatever you choose to rep.",
  ].join("\n\n"),
  craftEyebrow: "THE CRAFT",
  craftTitle: "AI SPEED. HUMAN HAND.",
  craftSubtitle:
    "Two ways to get art that actually looks like your car — generate instantly, or work with our designers.",
  craftPaths: [
    {
      icon: "sparkles",
      title: "AI GENERATION",
      description:
        "Upload a photo of your ride and get artistic renders in seconds. Refine backgrounds, colors, and layout until it feels right — then lock it in for print.",
    },
    {
      icon: "pen-tool",
      title: "IN-HOUSE DESIGNERS",
      description:
        "Want a hand-finished look? Our in-house designers take your brief and craft a custom illustration of your car — built with the same street-level taste as the brand.",
    },
  ],
  valuesEyebrow: "THE STANDARD",
  valuesTitle: "WHAT WE STAND FOR",
  valuesSubtitle:
    "Quality you can feel, shipping you can trust, and a guarantee that backs every order.",
  values: [
    { icon: "award", title: "Premium DTG Print", description: "Heavyweight cotton apparel with sharp, lasting prints." },
    { icon: "globe", title: "Printed On Demand", description: "Made when you order — less waste, worldwide reach." },
    { icon: "truck", title: "Fast Turnaround", description: "Produced in days, then shipped to your door." },
    { icon: "shield-check", title: "Satisfaction Guarantee", description: "Defects get a free reprint or a full refund." },
  ],
};

const announcement: ContentData<"announcement"> = {
  enabled: false,
  text: "",
  link: "",
  tone: "ignition",
  dismissible: true,
  startsAt: "",
  endsAt: "",
};

const conversion: ContentData<"conversion"> = {
  firstOrderPopup: true,
  recentOrderToasts: true,
};

const LEGAL_UPDATED = "7 December 2026";
const EMAIL_LINK = "[{{support_email}}](mailto:{{support_email}})";

const shipping: ContentData<"policy_shipping"> = {
  eyebrow: "SUPPORT",
  title: "SHIPPING",
  updated: LEGAL_UPDATED,
  intro:
    "Every Motor Element piece is printed to order for you, then shipped straight from our print partner's production facility.",
  sections: [
    {
      anchor: "",
      title: "Shipping cost",
      body: "**Shipping is free** on every order. There are no shipping fees added at checkout.",
    },
    {
      anchor: "",
      title: "Where we ship",
      body: [
        "We currently deliver to these {{shipping_country_count}} countries:",
        "{{shipping_countries}}",
        "Not on the list? [Get in touch](/contact) and we'll let you know if we can help.",
      ].join("\n\n"),
    },
    {
      anchor: "",
      title: "How long it takes",
      body: [
        "Delivery time has two parts:",
        [
          "- **Production:** {{production_days}}. Your design is printed, checked and packed after you order.",
          "- **Delivery:** usually {{shipping_days}}, depending on your country. [TO CONFIRM: delivery estimates per region, e.g. US / UK & EU / Australia & NZ]",
        ].join("\n"),
        "Orders that include a designer illustration start production once the artwork is finished, so they take longer than AI orders. [TO CONFIRM: designer artwork turnaround time]",
        "We don't currently offer expedited shipping.",
      ].join("\n\n"),
    },
    {
      anchor: "",
      title: "Tracking",
      body: [
        "You'll get an email with your tracking link as soon as your order leaves the facility. Tracking can take a few business days to show its first update.",
        "Items in the same order are sometimes printed at different facilities and arrive in separate packages.",
      ].join("\n\n"),
    },
    {
      anchor: "",
      title: "Customs, duties and taxes",
      body: "Orders shipped across borders may be charged import duties or taxes by your country's customs office. These charges are set by your local authorities and are not included in our prices. [TO CONFIRM: who pays duties/VAT for UK, EU, CH and NO deliveries]",
    },
    {
      anchor: "",
      title: "Address problems",
      body: [
        "Please double-check your shipping address at checkout. If a parcel is returned because the address was incomplete or incorrect, we can re-send it once you confirm the right address, but the re-shipping cost is paid by you.",
        `Spotted a mistake right after ordering? Email ${EMAIL_LINK} straight away. We'll fix it if your order hasn't gone into production yet.`,
      ].join("\n\n"),
    },
    {
      anchor: "",
      title: "Lost or damaged parcels",
      body: "If your tracking hasn't moved in a while, or your order arrives damaged, see our [returns policy](/returns) or [contact us](/contact) with your order number.",
    },
  ],
};

const returns: ContentData<"policy_returns"> = {
  eyebrow: "SUPPORT",
  title: "RETURNS & REFUNDS",
  updated: LEGAL_UPDATED,
  intro:
    "Every item is printed to order with your own design, so we can't take back items just because you changed your mind. If something is wrong with your order, we'll put it right.",
  sections: [
    {
      anchor: "",
      title: "When we reprint or refund",
      body: [
        "We'll send a free replacement or a refund if:",
        [
          "- the print is faulty: misprinted, smudged, cracked or misplaced;",
          "- the item is defective or arrived damaged;",
          "- you received a different product, color or size from what you ordered; or",
          "- your parcel was lost in transit. [TO CONFIRM: confirm lost parcels are covered]",
        ].join("\n"),
        "Report the problem within [TO CONFIRM: claim window, e.g. 30 days of delivery], with your order number and a photo of the issue.",
      ].join("\n\n"),
    },
    {
      anchor: "",
      title: "What we can't refund",
      body: [
        "- **Wrong size or variant ordered.** Please check the size guide before ordering. If this happens, contact us and we'll help with a replacement at a reduced price. [TO CONFIRM: replacement pricing for wrong-size orders]",
        "- **Change of mind** on a custom item once it has gone into production.",
        "- **Low contrast you approved.** A dark car on a dark garment can be hard to see. The live mockup shows how your design will look; if you go ahead with a low-contrast combination, that isn't a print fault.",
        "- **Incorrect address.** If you gave an incomplete or wrong shipping address, re-shipping is at your cost (see [shipping](/shipping)).",
      ].join("\n"),
    },
    {
      anchor: "",
      title: "Designer illustrations",
      body: "If you choose a designer illustration, our team creates your artwork by hand before production. [TO CONFIRM: whether customers approve a preview before printing, how many revisions are included, and when a designer order can still be refunded]",
    },
    {
      anchor: "",
      title: "Cancelling an order",
      body: `Ordered the wrong thing? Email ${EMAIL_LINK} as soon as possible. If your order hasn't gone into production yet, we can change or cancel it.`,
    },
    {
      anchor: "",
      title: "How refunds are paid",
      body: "Approved refunds go back to your original payment method. Your bank may take a few business days to show it. If it hasn't arrived after that, check with your bank or card provider first, then [contact us](/contact).",
    },
    {
      anchor: "",
      title: "Your legal rights",
      body: "This policy doesn't affect your statutory rights as a consumer. Under EU and UK rules, the 14-day right to cancel doesn't apply to goods made to your own specifications, but you're still protected if an item is faulty.",
    },
  ],
};

const privacy: ContentData<"policy_privacy"> = {
  eyebrow: "LEGAL",
  title: "PRIVACY POLICY",
  updated: LEGAL_UPDATED,
  intro:
    "This policy explains what personal data Motor Element collects when you use this website, why we collect it, who we share it with and the choices you have.",
  sections: [
    {
      anchor: "",
      title: "Who we are",
      body: `Motor Element ([TO CONFIRM: registered legal name and company number], [TO CONFIRM: registered address]) is the controller of your personal data. Contact us about privacy at ${EMAIL_LINK}.`,
    },
    {
      anchor: "",
      title: "What we collect",
      body: [
        "- **Order details:** your name, email address, shipping address and what you ordered.",
        "- **Payment:** payments are handled by Stripe. We never see or store your full card details.",
        "- **Your photos and designs:** the car photos you upload, your notes, and the artwork, backgrounds and text you create in the designer.",
        "- **Account details:** your email address and sign-in session if you create an account.",
        "- **Messages:** what you send us through the contact form or by email.",
        "- **Technical data:** basic request data such as IP address, used to keep the site secure and to limit abuse.",
      ].join("\n"),
    },
    {
      anchor: "",
      title: "How we use it",
      body: [
        [
          "- To create your artwork, take payment, print and ship your order (contract).",
          "- To send order confirmations, shipping updates and replies to your messages (contract and legitimate interest).",
          "- To prevent fraud and abuse of the site, such as rate-limiting the design tools (legitimate interest).",
          "- To keep records we are legally required to keep, such as tax and accounting records (legal obligation).",
          "- To feature your build in our gallery, **only** if you tick the opt-in box when you order (consent). You can withdraw this at any time.",
          "- To email you about new designs and offers, **only** if you tick the marketing box at checkout (consent). We record when and where you opted in. You can unsubscribe at any time by emailing us.",
        ].join("\n"),
        "We don't sell your personal data.",
      ].join("\n\n"),
    },
    {
      anchor: "",
      title: "Who we share it with",
      body: [
        "We use these service providers to run the shop:",
        [
          "- **Stripe** for payments and checkout.",
          "- **Printify** and its print facilities, which receive your name, shipping address and artwork to make and ship your order.",
          "- **fal.ai**, which processes your car photo and notes to generate the illustration using AI image models.",
          "- **Supabase** for our database, accounts and file storage.",
          "- **Resend** to send order and support emails.",
          "- **Vercel** to host the website and, if you accept analytics cookies, to measure page views and page speed.",
          "- **PostHog** to record technical errors so we can fix them. Error reports have emails, names and addresses removed. If you accept analytics cookies, PostHog may also keep a masked recording of the page around an error, with all text and form fields hidden.",
        ].join("\n"),
        "Some of these providers process data outside the UK and EU, such as in the United States. Where they do, transfers are covered by safeguards such as the European Commission's Standard Contractual Clauses.",
      ].join("\n\n"),
    },
    {
      anchor: "",
      title: "How long we keep it",
      body: "We keep order records for as long as we need them for your order, customer support and our legal and tax obligations. [TO CONFIRM: retention periods for orders, uploaded photos, unused designs and contact messages]",
    },
    {
      anchor: "cookies",
      title: "Cookies",
      body: [
        "We only use cookies and browser storage that the site needs to work:",
        [
          "- a sign-in session cookie if you log in to your account;",
          "- browser storage that remembers your cart; and",
          "- a cookie that remembers your cookie choice.",
        ].join("\n"),
        "We don't use advertising cookies. If you choose “Accept” in the cookie banner, we also load Vercel Analytics and Speed Insights, and PostHog stores an ID in your browser so error reports and masked error recordings can be linked to one visit. If you reject, or don't choose, none of that loads: we only send anonymous error reports that use no cookies or browser storage. You can change your choice at any time:",
        "{{cookie_settings_button}}",
      ].join("\n\n"),
    },
    {
      anchor: "",
      title: "Your rights",
      body: [
        "Depending on where you live, you can ask to access, correct, delete or receive a copy of your personal data, object to or restrict how we use it, and withdraw consent. California residents can also ask what we collect and ask us to delete it; we don't sell or share personal data for cross-context advertising.",
        `To make a request, email ${EMAIL_LINK}. You also have the right to complain to your local data protection authority. [TO CONFIRM: lead supervisory authority, e.g. Malta IDPC or UK ICO]`,
      ].join("\n\n"),
    },
    {
      anchor: "",
      title: "Children",
      body: "This site isn't aimed at children under 16, and we don't knowingly collect their data.",
    },
    {
      anchor: "",
      title: "Changes",
      body: "We may update this policy. The date at the top shows when it last changed. Questions? [Contact us](/contact).",
    },
  ],
};

const terms: ContentData<"policy_terms"> = {
  eyebrow: "LEGAL",
  title: "TERMS OF SERVICE",
  updated: LEGAL_UPDATED,
  intro:
    "These terms apply when you use motorelement.com and when you buy from us. By placing an order you agree to them, so please read them along with our [privacy policy](/privacy), [shipping](/shipping) and [returns](/returns) pages.",
  sections: [
    {
      anchor: "",
      title: "About us",
      body: `This website is run by Motor Element ([TO CONFIRM: registered legal name, company number and registered address]). You can reach us at ${EMAIL_LINK}.`,
    },
    {
      anchor: "",
      title: "Custom, made-to-order products",
      body: [
        "Our products are printed on demand with the design you create. The live mockup and previews show how your design will look, but colors and placement on the finished product can vary slightly because of screens, fabrics and the print process.",
        "Because items are made to your specifications, they can't be returned for a change of mind. Faulty or damaged items are covered by our [returns policy](/returns).",
      ].join("\n\n"),
    },
    {
      anchor: "",
      title: "Your photos and designs",
      body: [
        "- You must own the photos you upload, or have permission to use them. Don't upload anything illegal, hateful, or that infringes someone else's rights.",
        "- You keep ownership of your photos. You give us permission to use them, and the designs made from them, to create, show you and fulfil your order.",
        "- We only show your build publicly, for example in our gallery, if you opt in when you order.",
        "- Logos, badges and brand names on cars belong to their owners. We may refuse or cancel orders containing artwork we believe infringes trademarks or other rights, and refund you in full.",
      ].join("\n"),
    },
    {
      anchor: "",
      title: "AI-generated artwork",
      body: "Illustrations are created with AI image models from your photo and notes. Results are artistic interpretations and may not match every detail of your car. With AI illustrations you see the finished design before you order, so please check it carefully before you pay.",
    },
    {
      anchor: "",
      title: "Prices and payment",
      body: [
        "Prices are shown in US dollars and are confirmed at checkout. Payment is taken by Stripe when you place your order. [TO CONFIRM: whether prices include VAT/sales tax]",
        "We may cancel an order if a product is shown at a clearly wrong price or can't be fulfilled. If we do, you'll get a full refund.",
      ].join("\n\n"),
    },
    {
      anchor: "",
      title: "Shipping and delivery",
      body: "Delivery times are estimates. See our [shipping page](/shipping) for where we ship and how long it takes.",
    },
    {
      anchor: "",
      title: "Our liability",
      body: "Nothing in these terms limits liability that can't be limited by law, or your statutory rights as a consumer. Otherwise, our total liability for any order is limited to the amount you paid for it, and we aren't liable for losses that weren't foreseeable.",
    },
    {
      anchor: "",
      title: "Governing law",
      body: "These terms are governed by the laws of [TO CONFIRM: governing-law country]. If you're a consumer, you also keep the protection of the mandatory laws of the country where you live.",
    },
    {
      anchor: "",
      title: "Changes",
      body: "We may update these terms from time to time. The version in force when you place your order applies to that order.",
    },
  ],
};

export const DEFAULT_CONTENT: { [K in ContentKey]: ContentData<K> } = {
  hero,
  how_it_works: howItWorks,
  trust_strip: trustStrip,
  cta_banner: ctaBanner,
  about,
  announcement,
  conversion,
  policy_shipping: shipping,
  policy_returns: returns,
  policy_privacy: privacy,
  policy_terms: terms,
};

const designProcess: DefaultFaqItem = {
  question: "How does the AI design process work?",
  answer:
    "It's a simple 3-step process. First, upload a high-quality photo of your car — any make, model, or angle works. Our AI then turns it into an illustration of your vehicle in about a minute. You can tweak it, then customize the background, colors and text, and place it on the product of your choice. The whole thing takes under 5 minutes.",
  homePosition: 0,
};

const printQuality: DefaultFaqItem = {
  question: "What's the print quality like?",
  answer:
    "Apparel is printed with DTG (Direct to Garment), so the ink goes into the fabric rather than sitting on top. It feels soft to the touch and holds up wash after wash when you follow the care label. Mugs are glossy ceramic with a vivid, durable print.",
  homePosition: 1,
};

const notHappy: DefaultFaqItem = {
  question: "What if I'm not happy with my order?",
  answer:
    "We stand behind every product we ship. If there's a print defect, damage during shipping, or your order doesn't match what you designed, contact us and we'll arrange a free reprint or a refund. Because every item is made to order, we can't accept returns for change of mind or a wrong size. See our returns policy for the details.",
  homePosition: 2,
};

const shippingTime: DefaultFaqItem = {
  question: "How long does shipping take?",
  answer:
    "Once you place your order, production takes {{production_days}}. After that, delivery usually takes {{shipping_days}} depending on your location. Shipping is free, and you'll get a tracking link by email as soon as your order leaves the facility.",
  homePosition: 3,
};

const whichProducts: DefaultFaqItem = {
  question: "What products can I put my design on?",
  answer:
    "Right now we offer t-shirts, hoodies and mugs, with more product types on the way. Everything is printed on demand, so your design is made just for you.",
  homePosition: 4,
};

const anyPhoto: DefaultFaqItem = {
  question: "Can I use any car photo?",
  answer:
    "Absolutely. Our AI handles everything from JDM legends to European exotics, American muscle, trucks, and motorcycles. Any angle works — front, rear, 3/4, rolling shot, you name it. For the best results, use a clear and well-lit photo where your vehicle is the main subject with minimal obstructions.",
  homePosition: 5,
};

export const DEFAULT_FAQ_GROUPS: DefaultFaqGroup[] = [
  {
    slug: "design",
    title: "Designing",
    items: [
      designProcess,
      anyPhoto,
      {
        question: "Can I change the illustration after it's generated?",
        answer:
          "Yes. You can ask for tweaks to the illustration, then choose a background, add text and position everything on the garment. The live mockup shows how it will look before you add it to your cart.",
        homePosition: null,
      },
      {
        question: "What's the difference between AI and designer illustrations?",
        answer:
          "AI illustrations are generated in about a minute and you see the finished design before you order. A designer illustration is drawn by our team after you order, for builds that need a human touch. It takes longer than an AI illustration.",
        homePosition: null,
      },
      {
        question: "Can I get the digital file of my artwork?",
        answer:
          "Yes. Add the digital artwork download when you order and you'll get high-resolution files on your order confirmation page and in your confirmation email.",
        homePosition: null,
      },
    ],
  },
  {
    slug: "products",
    title: "Products",
    items: [
      whichProducts,
      printQuality,
      {
        question: "How do I choose my size?",
        answer:
          "Each product page has a size guide and fit notes. Our tees and hoodies are a unisex fit that runs true to size; size up for a looser fit. Not sure? Contact us before you order.",
        homePosition: null,
      },
    ],
  },
  {
    slug: "shipping",
    title: "Shipping",
    items: [
      shippingTime,
      {
        question: "Where do you ship?",
        answer:
          "We currently ship to {{shipping_country_count}} countries, including the US, Canada, the UK, most of Western Europe, Australia and New Zealand. The full list is on our shipping page.",
        homePosition: null,
      },
      {
        question: "Do you offer expedited shipping?",
        answer: "Not at the moment. Every order ships free with standard delivery.",
        homePosition: null,
      },
    ],
  },
  {
    slug: "orders",
    title: "Orders & returns",
    items: [
      notHappy,
      {
        question: "Can I change or cancel my order?",
        answer:
          "Email {{support_email}} as soon as possible. If your order hasn't gone into production yet, we can change or cancel it.",
        homePosition: null,
      },
      {
        question: "What payment methods do you accept?",
        answer:
          "Checkout is handled securely by Stripe. You can pay by card and any other payment methods Stripe shows you at checkout. We never see your full card details.",
        homePosition: null,
      },
    ],
  },
];

export const DEFAULT_REVIEWS: DefaultReview[] = [
  { authorName: "Matthew S.", rating: 5, body: "Excellent customer service", dateLabel: "Dec 2024", verified: true },
  {
    authorName: "Liam V.",
    rating: 5,
    body: "A very well put together website and stellar customer support made it super easy and pleasant to shop with you guys",
    dateLabel: "Dec 2024",
    verified: true,
  },
  {
    authorName: "Grenzpaket B.",
    rating: 5,
    body: "The support was great and helped me a lot, thank you very much",
    dateLabel: "Apr 2025",
    verified: true,
  },
  {
    authorName: "Blake A.",
    rating: 5,
    body: "The whole process was great and was easy to do. Michael was great also!",
    dateLabel: "May 2025",
    verified: true,
  },
];
