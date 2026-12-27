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
  body: "Upload a shot of your car. Pick a style and preview your custom tee, right down to the wheels and stance.",
  note: "",
  alt: "Custom Motor Element tee with an illustration of a red Honda NSX, made from the owner's photo",
  mobileImage: { src: "/images/gallery/t-shirt/lifestyle-nsx.jpg", width: 1024, height: 1024 },
  desktopImage: { src: "/images/hero-img2.jpg", width: 1920, height: 1068 },
};

const howItWorks: ContentData<"how_it_works"> = {
  eyebrow: "HOW IT WORKS",
  title: "FROM PHOTO TO PRINT",
  steps: [
    {
      icon: "upload",
      title: "Pick your shot",
      description: "Get the whole car in frame. A low three-quarter shot shows off the wheels, ride height and front end."
    },
    {
      icon: "sparkles",
      title: "Make it yours",
      description: "Choose an illustration style, swap the background and add your plate or a line of text."
    },
    {
      icon: "shirt",
      title: "Check the fit",
      description: "Preview the print on your tee, choose your colour and check the size guide. We print it to order."
    }
  ]
};

const trustStrip: ContentData<"trust_strip"> = {
  items: [
    {
      icon: "zap",
      title: "Instant preview",
      description: "See edits as you make them"
    },
    {
      icon: "award",
      title: "Printed to order",
      description: "Your design, straight onto the fabric"
    },
    {
      icon: "truck",
      title: "Track your order",
      description: "Follow your parcel from dispatch"
    },
    {
      icon: "shield-check",
      title: "Print issue?",
      description: "Send us a photo so we can help"
    }
  ]
};

const ctaBanner: ContentData<"cta_banner"> = {
  title: "WHICH CAR GOES ON YOUR TEE?",
  body: "Your first car, your daily or the project car that took over the garage. Pick a photo and start designing."
};

const about: ContentData<"about"> = {
  heroLine1: "EVERY CULTURE.",
  heroLine2: "YOUR ARTWORK.",
  heroBody:
    "Founded in 2018. Custom car apparel for people who actually drive, from American muscle and JDM to off-road rigs and Euro builds.",
  originEyebrow: "ORIGIN · EST. 2018",
  originTitle: "BUILT FROM THE DRIVER'S SEAT",
  originBody: [
    'Motor Element started in 2018 from a simple frustration: most "car merch" never featured your actual car. Stock silhouettes. Generic logos. Nothing that felt like the build you spent nights wrenching on.',
    "Our founder is a car enthusiast first, someone who lives the culture, not a print shop chasing trends. The goal was apparel that puts your ride front and center, whether it's muscle, JDM, off-road or anything in between, and personal enough to wear with pride.",
    "Years later, that idea still drives everything we make. Upload your car, shape the art, and take your build with you on a tee, a hoodie, or whatever you choose to rep.",
  ].join("\n\n"),
  craftEyebrow: "THE CRAFT",
  craftTitle: "INSTANT ART. HUMAN HAND.",
  craftSubtitle:
    "Two ways to get art that actually looks like your car: generate instantly, or work with our designers.",
  craftPaths: [
    {
      icon: "sparkles",
      title: "INSTANT RESULTS",
      description:
        "Upload a photo of your ride and get artistic renders in seconds. Refine backgrounds, colors, and layout until it feels right, then lock it in for print.",
    },
    {
      icon: "pen-tool",
      title: "IN-HOUSE DESIGNERS",
      description:
        "Want a hand-finished look? Our in-house designers take your brief and craft a custom illustration of your car, built with the same street-level taste as the brand.",
    },
  ],
  valuesEyebrow: "THE STANDARD",
  valuesTitle: "WHAT WE STAND FOR",
  valuesSubtitle:
    "Quality you can feel, shipping you can trust, and a guarantee that backs every order.",
  values: [
    { icon: "award", title: "Premium DTG Print", description: "Heavyweight cotton apparel with sharp, lasting prints." },
    { icon: "globe", title: "Printed On Demand", description: "Made when you order, so less waste and worldwide reach." },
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

const footer: ContentData<"footer"> = {
  description: "Custom car apparel, mugs and wall art made from your photos.",
  copyright: "Motor Element. All rights reserved.",
  slogan: "Built for the cars you build, drive and love.",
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
      body: [
        "**Standard shipping** is a flat rate per order: $5.99 to the US, $8.99 to the UK, EU, Switzerland and Norway, $9.99 to Canada, and $10.99 to Australia and New Zealand.",
        "**Express shipping** is a flat $12.99 per order and delivers in under a week. It's available for US addresses when every item in your order is a t-shirt. You choose your shipping at checkout.",
      ].join("\n\n"),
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
        "Need it sooner? Express shipping delivers t-shirt orders to US addresses in under a week (3 to 6 business days). It's offered at checkout when every item in your order is a t-shirt. For designer illustrations, the 1 to 2 days of artwork time comes first.",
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
  updated: "27 December 2026",
  intro:
    "This policy explains what personal data Motor Element collects when you use this website, why we collect it, who we share it with and the choices you have.",
  sections: [
    {
      anchor: "",
      title: "Who we are",
      body: "Motor Element Ltd (company number C 101092, Villa Lugano, No.1, Dawret in-Nawfragju, Xemxija, Malta) is the controller of your personal data. Contact us about privacy at [{{support_email}}](mailto:{{support_email}}).",
    },
    {
      anchor: "",
      title: "What we collect",
      body: [
        [
          "- **Order details:** your name, email address, shipping address and what you ordered.",
          "- **Payment:** payments are handled by Stripe. We never see or store your full card details.",
          "- **Your photos and designs:** the car photos you upload, your notes, and the artwork, backgrounds and text you create in the designer.",
          "- **Shared artwork:** if you share a design, a smaller picture of it with our logo, and which product you made it on. If you're signed in, place an order or share it from an order, we link it to you so we can delete it if you ask us to erase your data.",
          "- **Account details:** your email address and sign-in session if you create an account.",
          "- **Messages:** what you send us through the contact form or by email.",
          "- **Gift reminders:** if you sign up for them, your email address, the dates you choose and any name you give a date.",
          "- **Creator programme:** if you apply, your name, email address, country, Instagram and TikTok handles, PayPal email and the code you choose. If you join, also the orders that use your code, your commission and your payouts.",
          "- **How you use the site:** the pages and products you look at, what you add to your cart and order, and details such as your device and rough location. See Cookies below.",
          "- **Technical data:** basic request data such as IP address, used to keep the site secure and to limit abuse.",
        ].join("\n"),
      ].join("\n\n"),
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
          "- To email you about new designs and offers, **only** if you tick the marketing box at checkout or sign up for our first-order discount (consent). This includes reminders before your first-order code runs out, a discount if you leave a checkout unfinished, an invitation to refer friends after delivery, and a discount some time after your last order. We record when and where you agreed. You can unsubscribe at any time from the link in each email or by emailing us.",
          "- To remind you once if you enter your email at checkout but don't finish your order (legitimate interest). This reminder has no discount, and you can unsubscribe from the link in it.",
          "- To email you a design you ask us to send, and one reminder the next day with a discount if you haven't ordered (legitimate interest). We tell you this on the form, and you can unsubscribe from the link in each email.",
          "- To ask you for a review once after your order arrives, with a discount as a thank-you for any honest review (legitimate interest). The email can also link to a page where you can share your artwork. You can unsubscribe from the link in the email.",
          "- To run our refer a friend offer (legitimate interest). If you enter your email on a friend's referral page, we use it to send your discount code and check that it's your first order, not for other marketing. If a friend uses your link, we email you when you earn store credit, unless you've unsubscribed.",
          "- To send gift reminders, **only** if you sign up and confirm by email (consent). We email you 21 and 10 days before each date, every year, with gift ideas from our shop. This is separate from our marketing emails. You can change or stop your reminders at any time from the link in each one.",
          "- To run our creator programme (contract). We use your application to decide if you can join, then to set up your code, work out your commission, pay you and email you about it. We don't give creators any details about the customers who use their code. We count how many times a creator's link is opened each day, without cookies and without storing anything about who opened it.",
          "- To make a link and picture when you choose to share your artwork (legitimate interest). Anyone with the link can see the picture, including a number plate if your artwork shows one. The page doesn't show your name, email, photo or notes, and we ask search engines not to list it. If you've ordered from us, the page can also offer visitors 15% off their first order through your refer a friend link. We count shares, visits and clicks as totals, without storing who they came from.",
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
          "- **PayPal** to pay creators. It receives the creator's PayPal email and the amount.",
          "- **Printify** and its print facilities, which receive your name, shipping address and artwork to make and ship your order.",
          "- **fal.ai**, which processes your car photo and notes to generate the illustration using AI image models.",
          "- **Supabase** for our database, accounts and file storage.",
          "- **Resend** to send order, support, reminder and marketing emails.",
          "- **Vercel** to host the website and, if you accept or close the cookie banner, to measure page views and page speed.",
          "- **Google Analytics** to see how people find and use the shop, unless you choose “Reject” in the cookie banner. It doesn't receive your name, email or address.",
          "- **PostHog** to count page views, record technical errors and keep masked recordings of how pages are used, so we can fix problems and improve the site. Emails, names and addresses are removed, and recordings hide all text and form fields.",
        ].join("\n"),
        "Some of these providers process data outside the UK and EU, such as in the United States. Where they do, transfers are covered by safeguards such as the European Commission's Standard Contractual Clauses.",
      ].join("\n\n"),
    },
    {
      anchor: "",
      title: "How long we keep it",
      body: [
        "We keep your orders, uploaded photos, unused designs and contact messages for 1 year. Where the law requires us to keep some records for longer, such as invoices and tax records, we keep only those records, for as long as required.",
        "We keep gift reminder dates until you remove them or stop your reminders, which deletes your dates and your email address from the reminder list. Dates you don't confirm are deleted after 7 days. We keep a record of each reminder we sent for about 1 year after its date.",
        "We delete rejected creator applications after 6 months. If you join, we keep your details while you're a creator. You can ask us to erase them. We then keep only the payout records we need for our accounts.",
        "We keep shared artwork until you remove it. You can do that from the browser you shared it in, from your account, or by asking us. This deletes the picture and stops the link. We can't take back pictures that people saved or that still show in a chat. Links that nobody shares or opens are deleted after about 7 days.",
      ].join("\n\n"),
    },
    {
      anchor: "cookies",
      title: "Cookies",
      body: [
        "The site needs some cookies and browser storage to work. These include:",
        [
          "- a sign-in session cookie if you log in to your account;",
          "- a cookie that remembers a discount code from a link you opened or a code you entered, for up to 60 days;",
          "- browser storage that remembers the links you made, so you can remove them;",
          "- browser storage that remembers your cart; and",
          "- a cookie that remembers your cookie choice.",
        ].join("\n"),
        "We don't use advertising cookies.",
        "**Google Analytics** shows us how people find and use the shop. Its cookies, “_ga” and one that starts with “_ga_”, are on from the first page you open, before you make a choice, and last for up to 2 years. Google receives the pages you open, what you do in the shop, such as viewing a product, adding to your cart and ordering, your order reference and total, and details such as your device and rough location. We don't send Google your name, email or address, and its advertising features are off.",
        "**PostHog** counts page views and what people do in the shop, and keeps a masked recording of how you use the site, with all text and form fields hidden (legitimate interest). Until you accept, it uses no cookies or browser storage, so each page load is treated as a new visit.",
        "**Accept**, or closing the cookie banner, keeps Google Analytics on. It also loads Vercel Analytics and Speed Insights, and lets PostHog store an ID in your browser so one visit can be linked across pages.",
        "**Reject** turns Google Analytics off and deletes its cookies. PostHog recordings stop too. We still send PostHog page views, actions such as adding to your cart, order references and totals, and error reports, with no cookies or browser storage.",
        "We also count which of our car pages lead to orders. Unless you choose “Reject”, we send the car's name to PostHog and Google Analytics when you open its page, pick a product from it, add to your cart, start checkout or order. We send it to Stripe with your order too. We remember the last car page you opened until you leave or reload the site or, if you accept, until you close the tab.",
        "If you order after opening artwork someone shared, we note on your order which shared page you came from, unless you choose \"Reject\". We remember that page until you leave or reload the site or, if you accept, until you close the tab. The person who shared it isn't told.",
        "If you open the banner again after choosing, closing it keeps the choice you made. You can change your choice at any time:",
        "{{cookie_settings_button}}",
      ].join("\n\n"),
    },
    {
      anchor: "",
      title: "Your rights",
      body: [
        "Depending on where you live, you can ask to access, correct, delete or receive a copy of your personal data, object to or restrict how we use it, and withdraw consent. California residents can also ask what we collect and ask us to delete it; we don't sell or share personal data for cross-context advertising.",
        "To make a request, email [{{support_email}}](mailto:{{support_email}}). You also have the right to complain to your local data protection authority. Our lead supervisory authority is the Information and Data Protection Commissioner (IDPC) in Malta.",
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
  footer,
  policy_shipping: shipping,
  policy_returns: returns,
  policy_privacy: privacy,
  policy_terms: terms,
};

const designProcess: DefaultFaqItem = {
  question: "How do I turn a photo into a car T-shirt?",
  answer:
    "Upload a clear shot and choose a style. Your illustration usually takes about a minute. Add a background or text, then preview the print on your tee before ordering.",
  homePosition: 0,
};

const printQuality: DefaultFaqItem = {
  question: "How is the artwork printed?",
  answer:
    "We print directly onto the fabric of tees and hoodies. That keeps the print soft. Follow the care label to keep the colours looking sharp.",
  homePosition: 1,
};

const notHappy: DefaultFaqItem = {
  question: "What if the print arrives damaged or wrong?",
  answer:
    "Send us your order number and a photo of the problem. For damage, print defects or a design that doesn’t match your order, we’ll arrange a free reprint or refund. We can’t accept returns for a change of mind or the wrong size.",
  homePosition: 2,
};

const shippingTime: DefaultFaqItem = {
  question: "Will it arrive before my next meet?",
  answer:
    "Allow {{production_days}} for printing, then usually {{shipping_days}} for delivery. Check the shipping options at checkout and watch for your tracking email once your order ships.",
  homePosition: 3,
};

const whichProducts: DefaultFaqItem = {
  question: "What else can I put my car on?",
  answer:
    "Choose a hoodie or ceramic mug, or put your artwork on the garage wall with a satin poster or matte canvas print.",
  homePosition: 4,
};

const anyPhoto: DefaultFaqItem = {
  question: "Which angle works best for my car?",
  answer:
    "A front three-quarter shot is a good starting point. If the wheels are the story, try a side profile. For a big wing or a custom rear end, shoot from behind. Keep the whole car in frame and use even light.",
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
      {
        question: "Can I use a photo of someone else’s car for a gift?",
        answer:
          "Yes. Use a photo you took yourself or one you have permission to use. For a surprise, look through your photos from a road trip or a car meet you went to together.",
        homePosition: 6,
      },
      {
        question: "Can I use any make or model?",
        answer:
          "Yes. Your photo is the starting point, so you can use a classic, a modified daily driver or a one-off project. Pick a shot that shows the details you want in the artwork.",
        homePosition: 7,
      },
      {
        question: "Can I add a registration number or a message?",
        answer:
          "Use the text tool to add a registration number, a nickname or a date. Choose a background and check the spelling and placement in the preview before you order.",
        homePosition: 8,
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
        answer:
          "Yes, for US t-shirt orders. Express shipping is a flat $12.99 and delivers in under a week. You'll see it at checkout when every item in your cart is a t-shirt. Designer illustrations add 1 to 2 days for the artwork. Everything else ships with standard shipping at a flat rate: $5.99 to the US, $8.99 to the UK, EU, Switzerland and Norway, $9.99 to Canada, and $10.99 to Australia and New Zealand.",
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
