import Link from "next/link";
import { ArrowLeft, FileText, CreditCard, Mail, ShieldCheck } from "lucide-react";

export const metadata = {
    title: "Terms of Service, DPA & Payment Policy | ClubFlow",
    description:
        "Terms of Service, Data Processing Addendum (DPA), League Non-Affiliation, Playing Budget Disclaimer, and Stripe Connect Policy for ClubFlow (clubflow.org.uk).",
};

export default function TermsOfServicePage() {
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
                        href="/privacy"
                        className="text-xs font-semibold text-red-400 hover:text-red-300 transition-colors"
                    >
                        Privacy Policy →
                    </Link>
                </div>

                <div className="rounded-3xl bg-[#0d1322] border border-white/10 p-6 sm:p-10 space-y-8 shadow-2xl">
                    <div className="space-y-3 border-b border-white/10 pb-6">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-[11px] font-bold uppercase tracking-wider">
                            <FileText className="w-3.5 h-3.5" /> SaaS Terms, DPA &amp; Payment Policy
                        </div>
                        <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
                            Terms of Service
                        </h1>
                        <p className="text-xs text-neutral-400">
                            Effective Date: 14 December 2026 • Applies to{" "}
                            <span className="text-neutral-200 font-semibold">www.clubflow.org.uk</span>
                        </p>
                    </div>

                    <section className="space-y-2.5 text-sm text-neutral-300 leading-relaxed">
                        <h2 className="text-lg font-bold text-white">1. Acceptance &amp; Authority</h2>
                        <p>
                            By joining the ClubFlow waitlist, creating a club workspace, accepting a staff or player
                            invitation, or completing a payment via ClubFlow (
                            <span className="text-white">clubflow.org.uk</span>), you agree to these Terms of Service
                            and our{" "}
                            <Link href="/privacy" className="text-red-400 underline hover:text-red-300">
                                Privacy Policy
                            </Link>
                            . Where you register or administer a club workspace, you confirm that you are aged 18 or
                            over and authorised to act on behalf of that football club, team, or academy.
                        </p>
                    </section>

                    <section className="space-y-2.5 text-sm text-neutral-300 leading-relaxed">
                        <h2 className="text-lg font-bold text-white">
                            2. Club Ownership of Data, Player Accounts (16+) &amp; Acceptable Use
                        </h2>
                        <ul className="list-disc pl-5 space-y-1.5">
                            <li>
                                <strong className="text-white">Club Data Ownership:</strong> Your football club retains{" "}
                                <strong>100% ownership</strong> of all squad lists, match records, scouting notes, and
                                financial ledgers uploaded to your workspace.
                            </li>
                            <li>
                                <strong className="text-white">Player Account Age Requirement (16+):</strong> Self-serve
                                ClubFlow Player Accounts (<code className="text-xs">/signup/player</code>) are intended
                                for players aged <strong>16 or over</strong>. For youth or academy players under 16, any
                                account, availability RSVP, or payment link must be created and operated by a{" "}
                                <strong>parent or legal guardian</strong>.
                            </li>
                            <li>
                                <strong className="text-white">Acceptable Use:</strong> You agree not to upload unlawful
                                or defamatory content, enter confidential clinical medical records into coaching notes,
                                send unsolicited spam outside your club, or attempt to access another club&apos;s
                                private workspace without authorisation.
                            </li>
                        </ul>
                    </section>

                    <section className="space-y-2.5 text-sm text-neutral-300 leading-relaxed">
                        <h2 className="text-lg font-bold text-white">
                            3. Third-Party League Links, Opposition Scout &amp; Non-Affiliation
                        </h2>
                        <p>
                            ClubFlow is an <strong>independent software platform</strong> and is{" "}
                            <strong>
                                not affiliated with, endorsed by, sponsored by, or officially connected to The Football
                                Association (The FA), FA Full-Time, Football Mitoo, Pitching In, the Isthmian League, or
                                any other football governing body, league, or competition
                            </strong>
                            . All third-party league, competition, and club names remain the property of their
                            respective owners and are referenced strictly for factual identification.
                        </p>
                        <ul className="list-disc pl-5 space-y-1.5">
                            <li>
                                <strong className="text-white">User-Initiated Links:</strong> Standings, fixture sync,
                                and Opposition Scout summaries are generated solely at the request of an authenticated
                                user pasting a publicly accessible league or division URL for internal coaching and
                                match preparation.
                            </li>
                            <li>
                                <strong className="text-white">No Guarantee of External Availability:</strong> ClubFlow
                                claims no copyright over factual public match results or league standings and accepts no
                                liability if an external league website changes its format, restricts access, experiences
                                downtime, or contains inaccurate public figures.
                            </li>
                        </ul>
                    </section>

                    <section className="space-y-2.5 text-sm text-neutral-300 leading-relaxed">
                        <h2 className="text-lg font-bold text-white">
                            4. Playing Budgets, Bonuses, HMRC &amp; FA Compliance Disclaimer
                        </h2>
                        <p>
                            ClubFlow&apos;s optional <strong>Playing &amp; Staff Budget</strong>,{" "}
                            <strong>Matchday Bonus Tracker</strong>, <strong>Subs &amp; Payments</strong>, and financial
                            reporting features are <strong>internal budgeting and record-keeping aids only</strong>.
                            ClubFlow does <strong>not</strong> provide accounting, payroll, employment law, HMRC
                            PAYE/National Insurance, tax, or FA player-contract / non-contract registration advice. Each
                            football club and its committee remain solely responsible for complying with all applicable
                            HMRC tax and employment obligations, FA Rules, and league wage or registration regulations.
                        </p>
                    </section>

                    <section className="space-y-2.5 text-sm text-neutral-300 leading-relaxed">
                        <h2 className="text-lg font-bold text-white">
                            5. Waitlist, Season Passes, Founding Club Passes &amp; Workspace Plans
                        </h2>
                        <p>
                            Joining the ClubFlow waitlist or viewing a pre-built club preview is free and creates no
                            obligation to purchase. Paid ClubFlow workspace plans — including Half-Season Passes,
                            Annual/Season Passes, Founding Club Passes, or recurring subscriptions — are billed in GBP
                            (£) on the terms and pricing presented prior to checkout. Where a recurring plan is
                            purchased, Club Managers or Treasurers may cancel future renewals at any time from{" "}
                            <strong>Administration → Billing</strong> with zero cancellation fees.
                        </p>
                    </section>

                    <section className="space-y-2.5 text-sm text-neutral-300 leading-relaxed">
                        <h2 className="text-lg font-bold text-white flex items-center gap-2">
                            <CreditCard className="w-4 h-4 text-indigo-400" />
                            6. ClubFlow Pay &amp; Stripe Connect (Player Subs, Fees &amp; Fines)
                        </h2>
                        <p>
                            Clubs collecting player match subs, monthly memberships, signing-on fees, kit orders, or club
                            fines through ClubFlow Pay connect their own club or treasurer bank account via{" "}
                            <strong>Stripe Connect</strong> and are bound by the{" "}
                            <a
                                href="https://stripe.com/gb/legal/connect-account"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-indigo-300 underline hover:text-indigo-200"
                            >
                                Stripe Connected Account Agreement
                            </a>
                            .
                        </p>
                        <ul className="list-disc pl-5 space-y-1.5">
                            <li>
                                <strong className="text-white">Direct Club Settlement:</strong> Player payments are
                                collected on behalf of the connected football club and settled directly to the
                                club&apos;s verified bank account minus transparent processing/platform fees displayed
                                prior to checkout.
                            </li>
                            <li>
                                <strong className="text-white">Authorised Signatory:</strong> The individual completing
                                Stripe Connect onboarding confirms they are authorised by the club committee to operate
                                the nominated bank account.
                            </li>
                            <li>
                                <strong className="text-white">Refunds &amp; Chargebacks:</strong> Refund requests for
                                player subs, match fees, or waived fines must be directed to the relevant{" "}
                                <strong>Club Manager or Club Treasurer</strong>. Each connected club is financially
                                responsible for refunds, reversals, or card chargebacks on its own player transactions.
                                For accidental or duplicate ClubFlow SaaS workspace charges, contact{" "}
                                <a
                                    href="mailto:support@clubflow.org.uk"
                                    className="text-white underline hover:text-emerald-300"
                                >
                                    support@clubflow.org.uk
                                </a>{" "}
                                within 14 days for prompt review and refund.
                            </li>
                        </ul>
                    </section>

                    <section className="space-y-2.5 text-sm text-neutral-300 leading-relaxed">
                        <h2 className="text-lg font-bold text-white flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-emerald-400" />
                            7. Club Data Processing Addendum (UK GDPR Article 28)
                        </h2>
                        <p>
                            To the extent ClubFlow processes personal data of squad players, trialists, parents/guardians,
                            or staff on behalf of a club workspace:
                        </p>
                        <ul className="list-disc pl-5 space-y-1.5">
                            <li>
                                The <strong>Football Club is the Data Controller</strong> and{" "}
                                <strong>ClubFlow is the Data Processor</strong>, processing such data strictly on the
                                club&apos;s documented instructions to provide the platform.
                            </li>
                            <li>
                                The Club warrants that it has a valid lawful basis (and, for any sporting injury or
                                fitness availability status under UK GDPR Article 9, appropriate explicit player or
                                parental consent where required) before entering personal data into ClubFlow.
                            </li>
                            <li>
                                ClubFlow implements industry-standard encryption, strict tenant isolation by{" "}
                                <code className="text-xs">club_id</code>, and vetted sub-processors listed in our{" "}
                                <Link href="/privacy" className="text-red-400 underline hover:text-red-300">
                                    Privacy Policy
                                </Link>
                                , and permanently deletes or exports club data upon the Controller&apos;s instruction.
                            </li>
                        </ul>
                    </section>

                    <section className="space-y-2.5 text-sm text-neutral-300 leading-relaxed">
                        <h2 className="text-lg font-bold text-white">
                            8. Service Availability, Liability Cap &amp; Governing Law
                        </h2>
                        <p>
                            ClubFlow is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis without
                            warranty of uninterrupted availability. To the maximum extent permitted by UK law, ClubFlow
                            shall not be liable for indirect, consequential, or sporting/financial losses, and
                            ClubFlow&apos;s total aggregate liability to any club or user shall not exceed the total
                            SaaS workspace fees paid by that club to ClubFlow in the preceding 12 months (or £50 where no
                            fees have been paid). Nothing in these Terms excludes or limits liability for death or
                            personal injury caused by negligence, fraud, or any other liability that cannot be excluded
                            under English law. These Terms are governed by the laws of{" "}
                            <strong>England and Wales</strong>, and the courts of England and Wales shall have exclusive
                            jurisdiction.
                        </p>
                    </section>

                    <section className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                        <span className="text-neutral-300">
                            Legal, billing, or compliance enquiries:{" "}
                            <a
                                href="mailto:support@clubflow.org.uk"
                                className="text-white font-bold underline hover:text-indigo-300"
                            >
                                support@clubflow.org.uk
                            </a>
                        </span>
                        <a
                            href="mailto:support@clubflow.org.uk"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white font-semibold shrink-0"
                        >
                            <Mail className="w-3.5 h-3.5" /> Email Support
                        </a>
                    </section>
                </div>
            </div>
        </div>
    );
}
