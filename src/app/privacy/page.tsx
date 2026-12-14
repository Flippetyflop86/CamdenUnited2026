import Link from "next/link";
import { ArrowLeft, ShieldCheck, Lock, Mail } from "lucide-react";

export const metadata = {
    title: "Privacy Policy | ClubFlow",
    description:
        "UK GDPR Privacy Policy, PECR Waitlist & Cookie Notice, Youth Safeguarding, and Data Protection notice for ClubFlow (clubflow.org.uk).",
};

export default function PrivacyPolicyPage() {
    return (
        <div className="min-h-screen bg-[#060911] text-neutral-200 py-12 px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl mx-auto space-y-8">
                <div className="flex items-center justify-between gap-4">
                    <Link
                        href="/"
                        className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-400 hover:text-white transition-colors"
                    >
                        <ArrowLeft className="w-4 h-4" /> Back to ClubFlow
                    </Link>
                    <Link
                        href="/terms"
                        className="text-xs font-semibold text-red-400 hover:text-red-300 transition-colors"
                    >
                        Terms of Service →
                    </Link>
                </div>

                <div className="rounded-3xl bg-[#0d1322] border border-white/10 p-6 sm:p-10 space-y-8 shadow-2xl">
                    <div className="space-y-3 border-b border-white/10 pb-6">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
                            <ShieldCheck className="w-3.5 h-3.5" /> UK GDPR, Data Protection Act 2018 &amp; PECR
                        </div>
                        <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
                            Privacy Policy
                        </h1>
                        <p className="text-xs text-neutral-400">
                            Effective Date: 14 December 2026 • Applies to{" "}
                            <span className="text-neutral-200 font-semibold">www.clubflow.org.uk</span>
                        </p>
                    </div>

                    <section className="space-y-2.5 text-sm text-neutral-300 leading-relaxed">
                        <h2 className="text-lg font-bold text-white">1. Who We Are &amp; Controller vs. Processor Roles</h2>
                        <p>
                            ClubFlow (&ldquo;we&rdquo;, &ldquo;us&rdquo;, &ldquo;our&rdquo;) operates{" "}
                            <span className="text-white">www.clubflow.org.uk</span>, providing cloud software for
                            grassroots, semi-professional, and academy football clubs to manage squads, fixtures,
                            attendance, scouting, playing budgets, and club payments.
                        </p>
                        <ul className="list-disc pl-5 space-y-1.5 text-neutral-300">
                            <li>
                                <strong className="text-white">Waitlist, Club Managers &amp; Account Holders:</strong>{" "}
                                ClubFlow acts as the <strong>Data Controller</strong> for waitlist registrations,
                                manager/staff/player login credentials, billing records, and platform security logs.
                            </li>
                            <li>
                                <strong className="text-white">Club Workspace Records:</strong> Each football club acts
                                as the <strong>Data Controller</strong> for the squad roster, attendance records,
                                availability status, budget entries, and payment requests managed inside its private
                                workspace, while ClubFlow acts as the <strong>Data Processor</strong> under UK GDPR
                                Article 28 (see Section 7 of our{" "}
                                <Link href="/terms" className="text-red-400 underline hover:text-red-300">
                                    Terms of Service
                                </Link>
                                ).
                            </li>
                        </ul>
                    </section>

                    <section className="space-y-2.5 text-sm text-neutral-300 leading-relaxed">
                        <h2 className="text-lg font-bold text-white">2. Information We Collect</h2>
                        <ul className="list-disc pl-5 space-y-1.5">
                            <li>
                                <strong className="text-white">Waitlist &amp; Account Details:</strong> Name, email
                                address, club name, club role, optional social/WhatsApp handle or public league link
                                submitted for early-access workspace setup, and encrypted authentication credentials.
                            </li>
                            <li>
                                <strong className="text-white">Squad, Budget &amp; Football Operations Data:</strong>{" "}
                                Player and staff names, shirt numbers, positions, match appearances, goals, assists,
                                disciplinary cards, training attendance, optional pay/bonus ledger figures entered by a
                                club, and optional contact details for availability or payment notifications.
                            </li>
                            <li>
                                <strong className="text-white">
                                    Sporting Availability &amp; Injury Status (UK GDPR Article 9):
                                </strong>{" "}
                                Optional selection status (<code className="text-xs">Available</code>,{" "}
                                <code className="text-xs">Injured</code>, <code className="text-xs">Suspended</code>,{" "}
                                <code className="text-xs">Unavailable</code>) and estimated return dates entered by club
                                staff or players strictly for team selection. Clubs must not upload detailed clinical
                                medical records or confidential diagnoses into ClubFlow.
                            </li>
                            <li>
                                <strong className="text-white">Payment &amp; Payout Metadata:</strong> Payment request
                                amounts, due dates, settlement status, and Stripe session identifiers.{" "}
                                <strong className="text-emerald-300">
                                    ClubFlow never collects, sees, or stores full debit/credit card numbers or bank
                                    login credentials
                                </strong>{" "}
                                — all card, Apple Pay, Google Pay, and bank verification flows are processed directly by{" "}
                                <strong>Stripe Payments UK Ltd</strong> (PCI-DSS Level 1 certified).
                            </li>
                        </ul>
                    </section>

                    <section className="space-y-2.5 text-sm text-neutral-300 leading-relaxed">
                        <h2 className="text-lg font-bold text-white">
                            3. Youth &amp; Academy Players (Under-18 Safeguarding &amp; 16+ Account Rule)
                        </h2>
                        <p>
                            Self-serve ClubFlow Player Accounts are restricted to players aged{" "}
                            <strong>16 and over</strong>, or to a <strong>parent or legal guardian</strong> acting on
                            behalf of a player under 16. Clubs managing youth or academy teams are responsible for
                            obtaining appropriate parental or guardian consent before adding under-18 player details and
                            should enter a <strong>parent or legal guardian&apos;s email address</strong> rather than a
                            child&apos;s personal email for availability and payment requests. ClubFlow does not
                            knowingly market directly to children, and public payment/RSVP links never expose private
                            contact information or internal coaching notes.
                        </p>
                    </section>

                    <section className="space-y-2.5 text-sm text-neutral-300 leading-relaxed">
                        <h2 className="text-lg font-bold text-white">
                            4. Cookies, Local Storage &amp; Preview Link Analytics (UK PECR)
                        </h2>
                        <ul className="list-disc pl-5 space-y-1.5">
                            <li>
                                <strong className="text-white">Strictly Necessary Storage Only:</strong> ClubFlow uses
                                essential browser <code className="text-xs">localStorage</code>,{" "}
                                <code className="text-xs">sessionStorage</code>, and authentication tokens solely to
                                keep you signed in, remember your active squad/theme preferences, and speed up page
                                loads. We do <strong>not</strong> use third-party advertising cookies or cross-site ad
                                pixels.
                            </li>
                            <li>
                                <strong className="text-white">Preview &amp; Referral Analytics:</strong> When a
                                prospective club opens a bespoke ClubFlow preview link (<code className="text-xs">/claim/...</code>)
                                or joins the waitlist via a referral tag (<code className="text-xs">?ref=...</code>), we
                                record privacy-preserving engagement metrics (a non-reversible hashed visitor ID, device
                                type, referral channel, coarse region, and preview tab interactions) under Legitimate
                                Interests to measure outreach effectiveness.
                            </li>
                            <li>
                                <strong className="text-white">Waitlist &amp; Transactional Emails:</strong> If you join
                                our early-access waitlist, we email you confirmation and launch availability updates.
                                You can opt out at any time by replying &ldquo;Unsubscribe&rdquo; or emailing{" "}
                                <a
                                    href="mailto:support@clubflow.org.uk"
                                    className="text-white underline hover:text-emerald-300"
                                >
                                    support@clubflow.org.uk
                                </a>
                                .
                            </li>
                        </ul>
                    </section>

                    <section className="space-y-2.5 text-sm text-neutral-300 leading-relaxed">
                        <h2 className="text-lg font-bold text-white">5. Lawful Basis &amp; Zero Data Selling</h2>
                        <p>We process personal data solely to:</p>
                        <ul className="list-disc pl-5 space-y-1.5">
                            <li>Provide, secure, and support your club&apos;s workspace (Contractual Necessity);</li>
                            <li>
                                Send waitlist invitations, staff/player invites, availability links, and payment
                                reminders requested by you or your club (Consent / Legitimate Interests / Contractual
                                Necessity);
                            </li>
                            <li>
                                Process subscriptions and player-to-club payments via Stripe Connect, and maintain
                                statutory tax/accounting records (Legal Obligation).
                            </li>
                        </ul>
                        <p className="font-semibold text-white">
                            We never sell, rent, or trade club, staff, or player personal data with third parties.
                        </p>
                    </section>

                    <section className="space-y-2.5 text-sm text-neutral-300 leading-relaxed">
                        <h2 className="text-lg font-bold text-white">6. Trusted Infrastructure &amp; Sub-Processors</h2>
                        <ul className="list-disc pl-5 space-y-1.5">
                            <li>
                                <strong className="text-white">Supabase:</strong> Encrypted database storage and
                                authentication.
                            </li>
                            <li>
                                <strong className="text-white">Stripe Payments UK Ltd:</strong> Payment processing, Apple
                                Pay / Google Pay checkout, and Stripe Connect club bank payouts.
                            </li>
                            <li>
                                <strong className="text-white">Vercel:</strong> Cloud application hosting and TLS
                                encryption.
                            </li>
                            <li>
                                <strong className="text-white">Transactional Email (SMTP):</strong> Delivery of waitlist
                                confirmations, club invites, and payment/availability alerts.
                            </li>
                        </ul>
                    </section>

                    <section className="space-y-2.5 text-sm text-neutral-300 leading-relaxed">
                        <h2 className="text-lg font-bold text-white">7. Data Retention &amp; Your UK GDPR Rights</h2>
                        <p>
                            Club Managers can edit or permanently delete players, fixtures, budget logs, payment
                            requests, or their club workspace from inside ClubFlow, or request full deletion via support.
                            Waitlist entries are retained only while managing launch invitations or until you opt out.
                            Under the UK GDPR, you have the right to access, rectify, export, restrict, object to
                            processing, or request erasure of your personal data, and the right to lodge a complaint with
                            the UK Information Commissioner&apos;s Office (<span className="text-white">ico.org.uk</span>
                            ).
                        </p>
                    </section>

                    <section className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2.5 text-neutral-300">
                            <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
                            <span>
                                Privacy, GDPR &amp; Data Deletion Requests:{" "}
                                <a
                                    href="mailto:support@clubflow.org.uk"
                                    className="text-white font-bold underline hover:text-emerald-300"
                                >
                                    support@clubflow.org.uk
                                </a>
                            </span>
                        </div>
                        <a
                            href="mailto:support@clubflow.org.uk"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white font-semibold shrink-0"
                        >
                            <Mail className="w-3.5 h-3.5" /> Contact Privacy Team
                        </a>
                    </section>
                </div>
            </div>
        </div>
    );
}
