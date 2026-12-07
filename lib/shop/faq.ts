import { PRODUCTION_DAYS, SHIPPING_DAYS } from "./productContent";
import { SHIPPING_COUNTRIES, SUPPORT_EMAIL } from "./siteInfo";

export interface FaqItem {
  question: string;
  answer: string;
}

interface FaqGroup {
  id: string;
  title: string;
  items: FaqItem[];
}

const designProcess: FaqItem = {
  question: "How does the AI design process work?",
  answer:
    "It's a simple 3-step process. First, upload a high-quality photo of your car — any make, model, or angle works. Our AI then turns it into an illustration of your vehicle in about a minute. You can tweak it, then customize the background, colors and text, and place it on the product of your choice. The whole thing takes under 5 minutes.",
};

const printQuality: FaqItem = {
  question: "What's the print quality like?",
  answer:
    "Apparel is printed with DTG (Direct to Garment), so the ink goes into the fabric rather than sitting on top. It feels soft to the touch and holds up wash after wash when you follow the care label. Mugs are glossy ceramic with a vivid, durable print.",
};

const notHappy: FaqItem = {
  question: "What if I'm not happy with my order?",
  answer:
    "We stand behind every product we ship. If there's a print defect, damage during shipping, or your order doesn't match what you designed, contact us and we'll arrange a free reprint or a refund. Because every item is made to order, we can't accept returns for change of mind or a wrong size. See our returns policy for the details.",
};

const shippingTime: FaqItem = {
  question: "How long does shipping take?",
  answer: `Once you place your order, production takes ${PRODUCTION_DAYS}. After that, delivery usually takes ${SHIPPING_DAYS} depending on your location. Shipping is free, and you'll get a tracking link by email as soon as your order leaves the facility.`,
};

const whichProducts: FaqItem = {
  question: "What products can I put my design on?",
  answer:
    "Right now we offer t-shirts, hoodies and mugs, with more product types on the way. Everything is printed on demand, so your design is made just for you.",
};

const anyPhoto: FaqItem = {
  question: "Can I use any car photo?",
  answer:
    "Absolutely. Our AI handles everything from JDM legends to European exotics, American muscle, trucks, and motorcycles. Any angle works — front, rear, 3/4, rolling shot, you name it. For the best results, use a clear and well-lit photo where your vehicle is the main subject with minimal obstructions.",
};

export const HOME_FAQS: FaqItem[] = [
  designProcess,
  printQuality,
  notHappy,
  shippingTime,
  whichProducts,
  anyPhoto,
];

export const FAQ_GROUPS: FaqGroup[] = [
  {
    id: "design",
    title: "Designing",
    items: [
      designProcess,
      anyPhoto,
      {
        question: "Can I change the illustration after it's generated?",
        answer:
          "Yes. You can ask for tweaks to the illustration, then choose a background, add text and position everything on the garment. The live mockup shows how it will look before you add it to your cart.",
      },
      {
        question: "What's the difference between AI and designer illustrations?",
        answer:
          "AI illustrations are generated in about a minute and you see the finished design before you order. A designer illustration is drawn by our team after you order, for builds that need a human touch. It takes longer than an AI illustration.",
      },
      {
        question: "Can I get the digital file of my artwork?",
        answer:
          "Yes. Add the digital artwork download when you order and you'll get high-resolution files on your order confirmation page and in your confirmation email.",
      },
    ],
  },
  {
    id: "products",
    title: "Products",
    items: [
      whichProducts,
      printQuality,
      {
        question: "How do I choose my size?",
        answer:
          "Each product page has a size guide and fit notes. Our tees and hoodies are a unisex fit that runs true to size; size up for a looser fit. Not sure? Contact us before you order.",
      },
    ],
  },
  {
    id: "shipping",
    title: "Shipping",
    items: [
      shippingTime,
      {
        question: "Where do you ship?",
        answer: `We currently ship to ${SHIPPING_COUNTRIES.length} countries, including the US, Canada, the UK, most of Western Europe, Australia and New Zealand. The full list is on our shipping page.`,
      },
      {
        question: "Do you offer expedited shipping?",
        answer:
          "Not at the moment. Every order ships free with standard delivery.",
      },
    ],
  },
  {
    id: "orders",
    title: "Orders & returns",
    items: [
      notHappy,
      {
        question: "Can I change or cancel my order?",
        answer: `Email ${SUPPORT_EMAIL} as soon as possible. If your order hasn't gone into production yet, we can change or cancel it.`,
      },
      {
        question: "What payment methods do you accept?",
        answer:
          "Checkout is handled securely by Stripe. You can pay by card and any other payment methods Stripe shows you at checkout. We never see your full card details.",
      },
    ],
  },
];
