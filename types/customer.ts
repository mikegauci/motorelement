export interface Customer {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export type MarketingConsentSource = "checkout" | "admin" | "newsletter";

export interface CustomerSummary extends Customer {
  tags: string[];
  marketingConsent: boolean;
  marketingConsentAt: string | null;
  marketingConsentSource: MarketingConsentSource | null;
  anonymisedAt: string | null;
  orderCount: number;
  grossCents: number;
  refundedCents: number;
  ltvCents: number;
  firstOrderAt: string | null;
  lastOrderAt: string | null;
  channels: string[];
}

export interface CustomerEvent {
  id: string;
  customerId: string;
  type: string;
  message: string | null;
  data: Record<string, unknown>;
  createdAt: string;
}

export type ContactMessageStatus = "new" | "read" | "replied" | "archived";

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  orderNumber: string | null;
  subject: string | null;
  message: string;
  status: ContactMessageStatus;
  emailStatus: string;
  statusChangedAt: string | null;
  statusChangedBy: string | null;
  createdAt: string;
}
