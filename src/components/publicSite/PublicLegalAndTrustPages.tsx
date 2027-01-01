import React from 'react';
import {
  ArrowRight,
  FileText,
  KeyRound,
  Lock,
  RefreshCw,
  Scale,
  Server,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { RevealSection, StaggerGrid, StaggerItem } from './MotionPrimitives.tsx';
import type { PublicPageContext, PublicPageId } from './publicSiteData.ts';

type LegalPageId = Extract<
  PublicPageId,
  'security' | 'disclaimer' | 'terms' | 'privacy' | 'refund'
>;

interface LegalPagesProps {
  pageId: LegalPageId;
  ctx: PublicPageContext;
}

const LEGAL_NAV: Array<{ id: LegalPageId; label: string }> = [
  { id: 'security', label: 'Security & Architecture' },
  { id: 'disclaimer', label: 'Risk Disclosure' },
  { id: 'terms', label: 'Terms & Conditions' },
  { id: 'privacy', label: 'Privacy Policy' },
  { id: 'refund', label: 'Refund Policy' },
];

export const PublicLegalAndTrustPages: React.FC<LegalPagesProps> = ({ pageId, ctx }) => {
  const { onNavigate } = ctx;

  const LegalSubNav = () => (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b qx-hairline pb-3 text-xs">
      {LEGAL_NAV.map((item) => {
        const active = item.id === pageId;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            className={`relative pb-1 font-medium transition-colors whitespace-nowrap shrink-0 ${
              active
                ? 'text-[#0B111A] dark:text-[#F4F7FB]'
                : 'qx-text-muted hover:text-[#0B111A] dark:hover:text-[#F4F7FB]'
            }`}
          >
            {item.label}
            {active && (
              <span className="absolute left-0 right-0 -bottom-[13px] h-[2px] bg-[#2563EB] dark:bg-[#4D8DFF]" />
            )}
          </button>
        );
      })}
    </div>
  );

  /* ==================== 19. SECURITY & TECHNOLOGY ==================== */
  if (pageId === 'security') {
    return (
      <div className="space-y-8">
        <LegalSubNav />

        <RevealSection className="qx-surface rounded-2xl p-7 sm:p-10 space-y-4">
          <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#0891B2] dark:text-[#35D5F2]">
            Security Engineering · Cloud Infrastructure
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-[#0B111A] dark:text-[#F4F7FB]">
            Security &amp; Technology Architecture
          </h1>
          <p className="text-sm qx-text-muted max-w-3xl leading-relaxed">
            Qubrix is architected by Zorted Labs with zero-trust server verification, authenticated AES-256-GCM credential encryption, and isolated PostgreSQL persistence.
          </p>
        </RevealSection>

        <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[
            {
              icon: Lock,
              accent: 'text-[#009C63] dark:text-[#00D084]',
              title: 'AES-256-GCM Exchange API Key Vault',
              desc: 'Optional portfolio sync keys are encrypted server-side with unique 96-bit initialization vectors and authentication tags before database storage. Qubrix requires strictly read-only keys with zero withdrawal scope.',
            },
            {
              icon: KeyRound,
              accent: 'text-[#2563EB] dark:text-[#4D8DFF]',
              title: 'Firebase Token & RBAC Enforcement',
              desc: 'Every workspace API route verifies short-lived Firebase ID tokens server-side and checks granular role and feature permissions before returning private member, admin, or billing data.',
            },
            {
              icon: Server,
              accent: 'text-[#0891B2] dark:text-[#35D5F2]',
              title: 'Isolated Cloud SQL & Audit Trails',
              desc: 'Member entitlements, payment proofs, personal passwords, and system events reside inside parameterized Cloud SQL PostgreSQL tables with administrative action audit logging.',
            },
            {
              icon: ShieldCheck,
              accent: 'text-[#009C63] dark:text-[#00D084]',
              title: 'Rate-Limited Public Surfaces & Webhook Signing',
              desc: 'Public checkout, inquiry, and preview endpoints enforce strict IP/window rate limiting, CRLF sanitization, and cryptographic HMAC verification on payment callbacks.',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <StaggerItem
                key={card.title}
                className="qx-surface qx-card-hover rounded-2xl p-6 space-y-3"
              >
                <Icon className={`w-5 h-5 ${card.accent}`} />
                <h2 className="text-base font-display font-bold text-[#0B111A] dark:text-[#F4F7FB]">
                  {card.title}
                </h2>
                <p className="text-xs sm:text-sm qx-text-muted leading-relaxed">{card.desc}</p>
              </StaggerItem>
            );
          })}
        </StaggerGrid>

        <RevealSection className="qx-surface-elevated rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-display font-bold text-[#0B111A] dark:text-[#F4F7FB]">
              Security disclosure or institutional review?
            </h3>
            <p className="text-xs sm:text-sm qx-text-muted">
              Reach out to our engineering desk for responsible disclosure coordination or partner infrastructure questions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('contact')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] dark:bg-[#4D8DFF] dark:hover:bg-[#3B7DF0] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            Contact Security Desk <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </RevealSection>
      </div>
    );
  }

  /* ==================== 20. DISCLAIMER & RISK DISCLOSURE ==================== */
  if (pageId === 'disclaimer') {
    return (
      <div className="space-y-8">
        <LegalSubNav />

        <RevealSection>
          <article className="qx-surface rounded-2xl p-7 sm:p-10 space-y-7 max-w-4xl">
            <div className="border-b qx-hairline pb-5 space-y-2.5">
              <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-[#C27803] dark:text-[#F5B942]">
                <ShieldAlert className="w-4 h-4" />
                <span>Important Regulatory &amp; Trading Risk Notice</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-display font-bold tracking-tight text-[#0B111A] dark:text-[#F4F7FB]">
                Disclaimer &amp; Quantitative Risk Disclosure
              </h1>
              <p className="text-xs font-mono qx-text-muted">
                Effective Date: December 2026 · Qubrix by Zorted Labs
              </p>
            </div>

            <div className="space-y-6 text-sm qx-text-muted leading-relaxed">
              <section className="space-y-1.5">
                <h2 className="text-base font-display font-bold text-[#0B111A] dark:text-[#F4F7FB]">
                  1. Informational &amp; Educational Software Only — Not Financial Advice
                </h2>
                <p>
                  All quantitative scores, multi-timeframe consensus plans, 12-horizon machine learning envelopes, VPVR price levels, research reports, Telegram/Discord commentary, and backtests published on Qubrix are provided strictly for informational and educational research purposes. Neither Zorted Labs nor any affiliated analyst, agency partner, or automated model is acting as a registered investment adviser, broker-dealer, fiduciary, or portfolio manager.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-display font-bold text-[#0B111A] dark:text-[#F4F7FB]">
                  2. Substantial Risk of Capital Loss &amp; Digital Asset Volatility
                </h2>
                <p>
                  Trading spot cryptocurrencies, perpetual futures, emerging Alpha/Innovation zone tokens, and public equities carries substantial risk of loss and is not suitable for every market participant. High leverage, sudden macro catalysts, exchange liquidity gaps, smart contract vulnerabilities, and flash crashes can cause losses exceeding initial margin or bypassing anticipated Stop Loss boundaries.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-display font-bold text-[#0B111A] dark:text-[#F4F7FB]">
                  3. Probabilistic Limits &amp; Non-Guarantee of Historical Accuracy
                </h2>
                <p>
                  Closed-loop accuracy statistics, backtesting equity curves, and Triple-Barrier probability estimates reflect historical statistical calibration and simulated conditions. Past hit rates never guarantee future performance, and structural market regime shifts can invalidate previously reliable technical relationships.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-display font-bold text-[#0B111A] dark:text-[#F4F7FB]">
                  4. Illustrative Previews &amp; User Autonomy
                </h2>
                <p>
                  Charts and sample equity structures marked as illustrative or simulated on the public website exist solely to demonstrate interface design and analytical methodology. You assume sole responsibility for position sizing, tax obligations, regulatory compliance within your jurisdiction, and verifying live exchange quotes prior to executing any transaction.
                </p>
              </section>
            </div>
          </article>
        </RevealSection>
      </div>
    );
  }

  /* ==================== 21. TERMS & CONDITIONS ==================== */
  if (pageId === 'terms') {
    return (
      <div className="space-y-8">
        <LegalSubNav />

        <RevealSection>
          <article className="qx-surface rounded-2xl p-7 sm:p-10 space-y-7 max-w-4xl">
            <div className="border-b qx-hairline pb-5 space-y-2.5">
              <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-[#2563EB] dark:text-[#4D8DFF]">
                <Scale className="w-4 h-4" />
                <span>Master Service Agreement</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-display font-bold tracking-tight text-[#0B111A] dark:text-[#F4F7FB]">
                Terms &amp; Conditions of Service
              </h1>
              <p className="text-xs font-mono qx-text-muted">
                Last Updated: December 2026 · Qubrix (operated by Zorted Labs)
              </p>
            </div>

            <div className="space-y-6 text-sm qx-text-muted leading-relaxed">
              {[
                {
                  h: '1. Acceptance of Terms & Eligibility',
                  p: 'By accessing the Qubrix public website, creating an account, purchasing a membership package, or redeeming an agency license key, you agree to be bound by these Terms & Conditions, our Privacy Policy, Refund Policy, and Risk Disclosure. You represent that you are at least 18 years of age (or the age of majority in your jurisdiction) and legally permitted to use financial analytics software.',
                },
                {
                  h: '2. Scope of License & Account Access',
                  p: 'Zorted Labs grants active members a limited, non-exclusive, non-transferable, revocable license to access Qubrix dashboards, quantitative screeners, MTF tools, and downloadable reports solely for personal or authorized internal team research in accordance with your active tier (Free Starter, Pro Quant, or VIP Institutional).',
                },
                {
                  h: '3. Account Credentials & Read-Only Exchange Connections',
                  p: 'You are responsible for safeguarding your Firebase login credentials, optional Personal Workspace Password, and linked API secrets. When connecting external exchange accounts for portfolio synchronization, you agree to supply strictly read-only keys without withdrawal or transfer permissions.',
                },
                {
                  h: '4. Subscriptions, Payment Verification & License Keys',
                  p: 'Paid packages become active upon confirmed settlement via supported payment rails (Stripe Card, verified on-chain USDC/USDT/L1 crypto transfer, approved Manual Bank/Wise/Zelle confirmation, or valid partner license key). Zorted Labs reserves the right to hold pending orders under treasury verification until transaction hashes or bank references are authenticated.',
                },
                {
                  h: '5. Intellectual Property & Anti-Redistribution',
                  p: 'All source code, scoring weights, VPVR algorithms, UI assets, Qubrix Pocketbook PDF layouts, branding, and research articles belong exclusively to Zorted Labs. Unless expressly authorized under a signed White-Label Partner Agreement, you may not resell signals, scrape bulk endpoints, reverse-engineer proprietary calibration logic, or share paid VIP feeds with unauthorized third parties.',
                },
                {
                  h: '6. Market Feed Interruptions & Third-Party Services',
                  p: 'Qubrix ingests real-time public market feeds from third-party exchanges and data networks (including Binance, Bybit, and equity data providers). Zorted Labs does not warrant uninterrupted exchange API availability during upstream outages, network congestion, or extreme market volatility.',
                },
                {
                  h: '7. Limitation of Liability',
                  p: 'To the maximum extent permitted by applicable law, Zorted Labs, its founders, employees, and partners shall not be liable for any direct, indirect, incidental, consequential, or trading losses arising from use of or inability to use Qubrix software, delayed telemetry, or investment decisions executed outside or inside paper simulation tools.',
                },
                {
                  h: '8. Suspension, Termination & Modifications',
                  p: 'Accounts engaging in automated scraping, fraudulent chargebacks, fake transaction hash submissions, or abuse of community channels may be suspended or terminated immediately. Zorted Labs may update these Terms from time to time with revised effective dates published on this page.',
                },
              ].map((sec) => (
                <section key={sec.h} className="space-y-1.5">
                  <h2 className="text-base font-display font-bold text-[#0B111A] dark:text-[#F4F7FB]">
                    {sec.h}
                  </h2>
                  <p>{sec.p}</p>
                </section>
              ))}
            </div>
          </article>
        </RevealSection>
      </div>
    );
  }

  /* ==================== 22. PRIVACY POLICY ==================== */
  if (pageId === 'privacy') {
    return (
      <div className="space-y-8">
        <LegalSubNav />

        <RevealSection>
          <article className="qx-surface rounded-2xl p-7 sm:p-10 space-y-7 max-w-4xl">
            <div className="border-b qx-hairline pb-5 space-y-2.5">
              <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-[#0891B2] dark:text-[#35D5F2]">
                <FileText className="w-4 h-4" />
                <span>Data Protection &amp; Privacy Standards</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-display font-bold tracking-tight text-[#0B111A] dark:text-[#F4F7FB]">
                Privacy Policy
              </h1>
              <p className="text-xs font-mono qx-text-muted">
                Effective Date: December 2026 · Controller: Zorted Labs (Qubrix)
              </p>
            </div>

            <div className="space-y-6 text-sm qx-text-muted leading-relaxed">
              {[
                {
                  h: '1. Data We Collect',
                  p: 'When you interact with Qubrix, we collect only information necessary to operate secure authentication, billing verification, and customized market workspaces: (a) Identity & Profile Data (email address, display name, Firebase UID, workspace role); (b) Billing & Verification Records (package tier, payment method type, payer reference/TxID submitted during manual/crypto checkout — never raw full payment card numbers); (c) Workspace State (watchlists, price alerts, paper-trading journal entries, saved screener presets); and (d) Encrypted API Credentials (optional read-only exchange API keys stored using AES-256-GCM encryption).',
                },
                {
                  h: '2. How We Use Collected Information',
                  p: 'We process your data strictly to authenticate sessions, provision Free/Pro/VIP feature access, process checkout confirmations, deliver opt-in alert notifications (email/push/Telegram/Discord where configured by you), maintain audit trails against abuse, and respond to support or partnership inquiries submitted via Contact Us.',
                },
                {
                  h: '3. Local Storage & Session Preferences',
                  p: 'Qubrix uses essential browser localStorage and session tokens to remember Light/Dark theme selection, cached market snapshots for faster page responsiveness, and active referral/partner attribution codes. We do not sell personal browsing profiles to third-party advertising networks.',
                },
                {
                  h: '4. Infrastructure Processors & Data Sharing',
                  p: 'Core infrastructure operates via trusted cloud providers including Google Firebase Authentication (identity verification), Cloud SQL PostgreSQL (encrypted relational storage), and Stripe (card payment checkout when enabled). We disclose records only as required for infrastructure operation, fraud prevention, or binding legal obligation.',
                },
                {
                  h: '5. Security, Retention & Deletion Rights',
                  p: 'We retain account and billing verification records for as long as your account remains active or as needed to satisfy financial auditing requirements. You may request access, export, correction, removal of optional read-only API keys directly inside Settings, or full account deletion by contacting legal@zortedlabs.com.',
                },
              ].map((sec) => (
                <section key={sec.h} className="space-y-1.5">
                  <h2 className="text-base font-display font-bold text-[#0B111A] dark:text-[#F4F7FB]">
                    {sec.h}
                  </h2>
                  <p>{sec.p}</p>
                </section>
              ))}

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('contact')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-[#4D8DFF] hover:underline"
                >
                  Submit a Privacy or Data Access Request <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </article>
        </RevealSection>
      </div>
    );
  }

  /* ==================== 23. REFUND & CANCELLATION POLICY ==================== */
  return (
    <div className="space-y-8">
      <LegalSubNav />

      <RevealSection>
        <article className="qx-surface rounded-2xl p-7 sm:p-10 space-y-7 max-w-4xl">
          <div className="border-b qx-hairline pb-5 space-y-2.5">
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-[#009C63] dark:text-[#00D084]">
              <RefreshCw className="w-4 h-4" />
              <span>Billing Transparency</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-display font-bold tracking-tight text-[#0B111A] dark:text-[#F4F7FB]">
              Refund &amp; Cancellation Policy
            </h1>
            <p className="text-xs font-mono qx-text-muted">
              Effective Date: December 2026 · Qubrix by Zorted Labs
            </p>
          </div>

          <div className="space-y-6 text-sm qx-text-muted leading-relaxed">
            {[
              {
                h: '1. Subscription Cancellation',
                p: 'You may cancel recurring billing renewals at any time before your next billing date. Upon cancellation, your active Pro Quant or VIP Institutional entitlements remain usable through the end of the already-paid period before transitioning cleanly back to Free Starter.',
              },
              {
                h: '2. Digital Software Entitlements & Refund Eligibility',
                p: 'Because Qubrix grants immediate digital access to live quantitative models, AI research quotas, downloadable reports, and VIP community rooms upon activation, completed subscription periods are generally non-refundable once substantial platform usage or downloads have occurred. However, if you experience duplicate billing, failed automatic activation after settled payment, or technical non-delivery, contact support@zortedlabs.com within 7 days with your order reference for prompt correction or full refund.',
              },
              {
                h: '3. Cryptocurrency Transfers (USDC / USDT / BTC / ETH / SOL)',
                p: 'Blockchain transfers are irreversible at the network protocol level. Always verify the exact wallet address and chain (for example, TRC-20 vs ERC-20 vs Base) before sending funds. Where an approved overpayment or technical settlement refund is granted on a crypto order, refunds are issued cleanly to a verified originating or nominated stablecoin address.',
              },
              {
                h: '4. Agency License Keys & Promotional Coupons',
                p: 'Membership time unlocked via promotional coupons or third-party Agency Partner License Keys is governed by the issuing partner’s resale terms unless caused by a verified platform fault.',
              },
            ].map((sec) => (
              <section key={sec.h} className="space-y-1.5">
                <h2 className="text-base font-display font-bold text-[#0B111A] dark:text-[#F4F7FB]">
                  {sec.h}
                </h2>
                <p>{sec.p}</p>
              </section>
            ))}
          </div>
        </article>
      </RevealSection>
    </div>
  );
};
