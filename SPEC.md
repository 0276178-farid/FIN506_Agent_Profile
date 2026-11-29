# SPEC: Unstuck

Last updated: 2026-10-29 · Owner: Farid Pacheco Salum (individual project, no partner assigned)

## Problem

People who receive recurring income from a physical asset (rental property) let that
money pile up in a bank account earning nothing, month after month. They know how to
manage the asset they already own, but they have no criterion for deciding what to do
with the cash it generates. The options available today — the bank's pagaré, the fund
the account executive offers, an investment app — either are not explained in terms
this person can compare against what she already understands, or they present a list
of instruments without saying which one matches her time horizon and her tolerance
for loss. The result is inaction: the money sits still.

## User

N., 54, Mexico City. She owns and rents out property, and has bought and sold
four over twenty years. She already invests: she holds savings funds and has
used a financial adviser, whom she left because she felt her money was not being
worked hard enough. MXN 200,000 has sat in her current account for years, used
only to pay maintenance on the apartments. Her horizon on that money is ten
years or more. She is not stuck because she cannot invest; she is stuck because
she has not found anyone she trusts to tell her where. Interview notes are kept
outside the repository.

## Core flow

Setup, done once and revisited when something changes:

1. **Size the reserve.** The person enters how many units they rent, the total
   monthly rent, the annual property tax, and how long a unit typically sits empty
   between tenants. Unstuck returns a target reserve, itemised.
2. **Locate the reserve.** The person enters the cash they hold liquid today.
   Unstuck returns the shortfall, or the excess that has been sitting idle.

The monthly loop:

3. **This month.** The person enters the rent actually received and the amounts
   already committed this month.
4. **The decision.** Available is rent received minus committed. If the reserve is
   below target, the available amount tops it up first. Whatever remains is
   investable.
5. **The split.** The investable amount is divided across short, medium and long
   term by the person's horizon and their answer to a 10% drop.
6. **The destinations.** Each bucket is matched to a specific instrument.
7. **Execution.** A guide walks the person through placing it at the institution.
8. **Confirmation and record.** The person states what they actually sent, and the
   month is stored, so the record builds across months.

## Data model (plain words)

- **User**: name, estimated monthly income, target horizon, risk profile (the result
  of the three questions).
- **Goal**: belongs to a User. Has a description, a target amount and a horizon in
  months.
- **Contribution**: belongs to a Goal. Has an amount, a date and a status (pending or
  confirmed). A Contribution only counts towards the projection once the user has
  confirmed it by entering the amount she transferred. All are simulated.
- **Scenario**: the projection computed from the Contributions and an assumed rate.
  Not stored; recalculated on demand.
- **Guide step**: belongs to the execution walkthrough. Has an order, a short
  instruction and what the user should expect to see on the institution's screen.
  Generic to the institution, never specific to a security.

All data is invented. There is no real personal data in this repository.

## Money rules

Every rule below is implemented as a commented function.

1. **Allocation by horizon.** The suggested split depends on when the person
   says she would need the money:
   - under 2 years: 100% short term
   - 2 to 5 years: 40% short, 40% medium, 20% long
   - over 5 years: 20% short, 30% medium, 50% long

   Why the horizon leads: a long-term instrument can be down exactly when the
   money is needed, and no amount of nerve changes the date.

   Why 40/40/20 and not something else: between two and five years the money
   must be whole on a date she can name, so the two buckets that can be relied
   on carry 80% of it, and the long bucket carries only what she could do
   without if it fell. Past five years the weights invert toward the bucket
   that compounds, because time is what makes a fall survivable. These are
   judgements, not optimisations. No mean-variance model sits behind them, and
   saying so is more honest than implying one does.

2. **Risk adjustment.** The answer to "what would you do if the balance
   dropped 10 percent" shifts the split; it never sets it:
   - "I would sell": move 20 points from long to short
   - "I would hold": no change
   - "I would invest more": move 10 points from short to long

   Why 20 against 10, and not the same both ways: the two answers are not
   mirror images. Someone who says she would sell in a fall is reporting what
   she is likely to actually do under stress, and acting on it prevents a loss
   she would otherwise realise at the worst moment. Someone who says she would
   invest more is predicting her own behaviour in a situation she is not in,
   and people are reliably worse at that than at the first. The asymmetry
   prices how far each answer can be trusted.

   Why the shift is capped twice: it cannot take more than the source bucket
   holds, AND it cannot put money into a bucket the horizon set to zero. Under
   a two-year horizon both answers are therefore inert — "I would sell" has
   nothing more conservative to move to, and "I would invest more" has nowhere
   the horizon permits. The second cap was missing until 29 November 2026: the
   app moved 10 points into long term for a person who had just said she
   needed the money within two years, which is the exact thing rule 1 exists
   to prevent.

3. **Assumed annual rates.** Short term 6.3%, medium 9.2%, long term 12.0%,
   shown on the projection screen and labelled as assumptions.
   - Short: CETES 28 days, placed at 6.18%-6.25% in Banxico's weekly auctions
     during 2026.
   - Long: the S&P/BMV IPC has returned an average 12.02% a year in pesos
     since 1998.
   - Medium: not chosen, derived. A half-and-half blend of the two above,
     (6.3 + 12.0) / 2 = 9.2%.

   None of the three is a forecast. They are the arithmetic the projection
   runs on, and the screen says so.

4. **Named instruments.** Unstuck names a specific instrument for each bucket.
   This is what requires registration in the CNBV's Registro de Asesores en
   Inversiones under article 225 of the Ley del Mercado de Valores. Until that
   registration exists, every instrument the app shows is invented and
   labelled "Demo mode".

5. **Amounts in integer centavos.** No floating-point arithmetic for money.

6. **Rounding.** Amounts are split in integer centavos. When a percentage split
   leaves a remainder, the remainder goes to the bucket with the largest
   percentage, so the three buckets always sum exactly to the amount invested. When
   two buckets tie for the largest percentage, the order is short, then medium,
   then long: the leftover centavos go to the most conservative of the tied
   buckets.

7. **Bucket explanations.** Each bucket is shown with one sentence, naming no
   instrument:
   - Short term: money you may need soon. It moves very little, and it is there
     when you ask for it.
   - Medium term: money you can leave for a few years. It moves more, and it has
     time to recover.
   - Long term: money you will not touch. It moves the most, and the years do the
     work.

8. **Confirmed amount.** The user confirms the amount she actually transferred,
   which may differ from the suggested amount. The buckets are recalculated with the
   same percentages and the same remainder rule. Zero and negative amounts are
   rejected. The app never requires the suggested amount: step 5 exists because the
   transfer cannot be detected, and requiring a match would ask the user to lie.

9. **Projection.** Each bucket grows at an assumed annual rate: short term 7%,
   medium term 9%, long term 12%. The bank comparison grows at 0%. The rates are
   assumptions, shown on screen as such, and the projection is always labelled a
   scenario, never a guarantee. Money rule 4 still applies: the projection is
   computed in integer centavos.

10. **The three questions.** The purpose is recorded as free text and shown back to
   the user on the allocation screen, but it does not change the split. The horizon
   decides and the risk answer adjusts it; adding purpose as a third dimension would
   be a rule I could not defend at the live defence.

11. **The contribution.** The amount the user sets aside is a recurring monthly
    contribution, not a lump sum. The allocation and the confirmation in Money rule 7
    apply to one month's contribution. The projection assumes she contributes the
    same amount every month.

12. **How the projection is computed.** Each bucket compounds monthly at the monthly
    equivalent of its annual rate from Money rule 8: (1 + annual rate) ^ (1/12) − 1.
    Contributions are added at the end of each month, so a contribution earns nothing
    in the month it is made. The starting balance is zero. The bank comparison
    receives the same contributions and grows at 0%, so its balance is simply the
    contribution times the number of months. Everything in integer centavos, with
    the remainder rule in Money rule 5.    
    Rounding within the projection: each bucket's balance is rounded to the nearest
    whole centavo after the month's growth is applied, and the contribution is added
    after that. The next month compounds on the rounded balance. A real account
    statement never holds a fraction of a centavo, and interest is credited rounded,
    so compounding on anything else would show a balance the institution could not
    actually hold.

13. **Input limits.** Amounts are positive whole centavos. The amount set aside may
    not exceed the available amount, which is rent received minus what is already
    committed this month. The app says so when it does not. Because rental income is
    irregular, this is recalculated every month rather than configured once.

14. **Fixed-point growth factors.** A monthly growth factor is fractional, so
    applying it directly to a centavo balance would be floating-point arithmetic on
    money, which Money rule 4 forbids. Each factor is therefore derived once from the
    annual rate, multiplied by 1,000,000,000,000 and rounded to a whole number. Growth
    is then a BigInt balance times that whole number, divided by the same scale, with
    the result rounded to the nearest centavo per Money rule 11. Floating point
    appears only when the factor is first derived; it never touches a balance.

15. **Reserve sizing.** The target reserve is the sum of three parts: a vacancy
    allowance (vacancy months x average monthly rent per unit), a repair allowance
    (a percentage of annual rent, default 7%), and the annual property tax. Every
    input and the default belong to the person, and the screen shows each part
    separately so the total is never a black box. The 7% default comes from the
    landlord I interviewed, who pays for appliances in her furnished units and
    nothing in her unfurnished ones. Vacancy months are held and stored in tenths
    as an integer, so fractional months remain exact and no float enters the
    rent-based money calculation.

16. **The reserve comes first, and the excess is separate.** When the held reserve
    is below target, the month's available amount tops up the shortfall before
    anything is invested, and only the remainder is investable. When the reserve
    is at or above target, the whole available amount is investable. Any excess
    held above target is a one-time release, not monthly flow: it is reported and
    allocated on its own, and it never enters the monthly investable amount.

17. **Named instruments.** Unstuck names a specific instrument for each bucket.
    This is what requires registration in the CNBV's Registro de Asesores en
    Inversiones, under article 225 of the Ley del Mercado de Valores. Until that
    registration exists, every instrument the app shows is invented and labelled
    "Demo mode", exactly like the institution in the execution guide.

## The guide's fictional screens

The execution guide demonstrates "Casa de Bolsa Demo". Every screen is invented and
labelled "Demo mode". Four steps:

1. **Open the account.** The institution asks for: full name, CURP, date of birth,
   address, and a photo of an official ID. Expect to wait one business day for
   approval.
2. **Fund the account.** The institution shows a CLABE in your own name. Transfer to
   it from your bank, exactly as you would to any other account. The money arrives
   the same day.
3. **Choose where it goes.** The institution's screen lists its options grouped by
   term. Match each of your three buckets to the group with the same term.
4. **Confirm.** The institution shows the amount and the term before you confirm.
   Check that the amount matches what you intended.

No real institution's interface is reproduced, and no instrument is named.

The transfer screen shows no usable account number. The destination is a visibly
non-transferable placeholder, not a plausible CLABE, labelled "Demo mode". A
realistic-looking account number could be copied and used by mistake.

## Demo inputs

Until steps 1 and 2 exist, steps 3 and 4 run with these hardcoded values:

- Amount to invest: 2,000,000 centavos (MXN 20,000.00)
- Horizon: 2 to 5 years
- Risk answer: "I would hold"

Expected result under Money rules 1 and 2: 40% short, 40% medium, 20% long —
800,000 / 800,000 / 400,000 centavos.

## Dependencies (closed list)

Anything outside this list requires a BITACORA.md entry explaining why it was added.

- HTML, CSS and plain JavaScript. No frameworks, no external libraries, no build step.
- Nothing else.

## Out of scope this semester

Written down so the agent and I stop re-litigating it.

- Real payments and real movement of money.
- Real KYC, identity verification, client file.
- Real order execution in the market.
- Recommending specific named instruments (regulatory implications: see note below).
- Native mobile app.
- Video content. The execution guide is text and static screens only.
- Guides for a real institution. The execution guide demonstrates a fictional
  institution, "Casa de Bolsa Demo", with invented screens labelled "Demo mode".
  Imitating a real institution's interface would borrow its brand and would need
  maintenance every time it changes.
- More than one user role (no adviser view, no admin view).
- Integration with any real financial institution.
- Automatic confirmation of transfers. Step 5 is in scope: the user types the amount
  she transferred and the position moves from pending to confirmed. Detecting the
  transfer automatically is not.

## Regulatory position

- The product does not receive, hold or transfer the user's money.
- The product does not grant credit.
- The product does not promise or pay a yield; any projection is shown labelled as
  an assumed scenario, not as a guarantee.
- The execution guide explains how to operate a third party's application and what its
  fields mean. It does not tell the user which security to buy. Article 225 of the Ley
  del Mercado de Valores reserves habitual, professional and *individualised*
  recommendations on securities to registered advisers; explaining how an interface
  works names no security and makes no recommendation. Naming an instrument would.
- The product does not confirm on the user's behalf that an investment was made. It
  shows a position as pending until the user states the amount she transferred, so the
  interface never implies money is invested when it may not be.
- Implied vehicle: no licence of my own. A real version would operate on a licensed
  partner (a casa de bolsa or a fund distributor), which would custody the money and
  execute the orders.
- If the product recommended specific securities, the asesor en inversiones
  registration under article 225 of the Ley del Mercado de Valores would apply, and
  the CNBV's Registro de Asesores en Inversiones is where that registration lives.
  That is why naming specific instruments is out of scope this semester, and why it
  is the first thing on the roadmap in LATER.md.

### Verification status, 16 November 2026

- **Asesor en inversiones.** Confirmed against the CNBV's own site. Article 225
  of the Ley del Mercado de Valores requires registration with the Commission,
  in the Registro de Asesores en Inversiones, for anyone who habitually and
  professionally gives individualised investment recommendations on securities.
  This is the basis for Money rule 3, and it is the registration Unstuck would
  need the day it names an instrument.
- **IFPE capital.** 500,000 UDIs for national currency only, 700,000 with foreign
  currency or virtual assets, under articles 6 to 8 of the CUITF. Confirmed across
  several law-firm and press sources, but I did not read the CUITF text itself, so
  this is secondary, not primary.
- **Bank capital.** Not verified. The figure is in the tens of millions of UDIs
  and a bank is out of reach at this stage either way, so I removed the precise
  number rather than cite one I had not checked.
- **Comparable multiple.** 2.4x, the median revenue multiple of the public fintechs
  presented in FIN506 Session 25 (range 1.3x to 6.8x). Verified against the course
  material, 16 November 2026.
- **Exit multiple and discount rate.** Assumptions. The 4.0x exit multiple sits
  above the 2.4x class median because it prices a sale after five years of growth,
  not the company as it stands; the sensitivity table on slide 9 shows what happens
  between 2.0x and 6.0x.

None of this has been reviewed by a lawyer.

## Unit economics the model must show

| Number | Value | Period | Source |
|---|---|---|---|
| Price (ARPU) | MXN 199 | per user, per month | Assumption; chosen price, comparable to a streaming subscription |
| Gross margin | 90% | per month | Assumption; payment gateway ~3.6% + hosting |
| Monthly churn | 8% | per month | Assumption; value concentrates at setup |
| Average lifetime | 12.5 months | | 1 / 0.08 |
| Contribution | MXN 179 | per user, per month | 199 × 0.90 |
| CAC | MXN 40 | per paying user | Assumption; 20 hrs of my time at MXN 150/hr ÷ 80 users |
| LTV | MXN 2,238 | per user | 179 × 12.5 |
| LTV/CAC | 56x | | 2,238 / 40 |
| Payback | 0.2 months | | 40 / 179 |

Assets under management does not apply: Unstuck never holds or manages the user's
capital. The number that decides the business is subscribers × price − cost of
acquiring them.

The 56x ratio only holds while the free WhatsApp channel lasts (~80 users). At a
realistic paid CAC of MXN 800: LTV/CAC = 2.8x, payback = 4.5 months.

## Account rules

1. **An account is required.** Nothing but the sign-up and sign-in
   screens is shown until the person is signed in.
   Why: this is a subscription product, and a person's reserve and
   month history are theirs alone.

2. **Passwords: length first, composition second.** Minimum 12
   characters, with at least one lowercase letter, one uppercase
   letter, one digit and one symbol. Enforced by Supabase Auth,
   not by the page.
   Why: length is the strongest single factor, so it leads. Current
   guidance (NIST SP 800-63B) prefers checking a password against
   known-breached lists over forcing composition, because composition
   rules push people toward predictable substitutions. Supabase
   offers exactly that check (HaveIBeenPwned), but only on paid
   tiers; this project runs on the free tier, so the composition
   rule stands in for it. Breach checking is on the roadmap.

3. **Each person sees only their own data, and the database enforces
   it.** Row Level Security policies restrict every row to auth.uid().
   Why: a check in the browser is a suggestion, because the browser
   belongs to the user. A policy in Postgres is a rule, because it
   runs where the user cannot reach it.

4. **Money crosses the wire as a string of centavos.** Amounts are
   stored as text and read back with BigInt(), never Number().
   Why: the same rule that governs localStorage. A JSON number is a
   float, and floats are banned for money.

5. **The data no longer stays on the device.** The line that said it
   did is removed, and the privacy notice says what is stored and
   where.

## Changelog

| Date | Change | Why | Approved by |
| 2026-08-30 | Initial SPEC | First project configuration | Farid Pacheco Salum |
| 2026-08-30 | Added confirmation step to core flow and status to Contribution | Without it the app could show a projection for money the user never actually transferred | Farid Pacheco Salum |
| 2026-08-30 | Added an execution guide inside step 4 | The user is not blocked by not knowing what to buy, she is blocked by not knowing how to operate the institution's app. This is where users are lost, so it belongs in the core flow rather than in a separate product | Farid Pacheco Salum |
| 2026-10-27 | Added Money rules section: allocation by horizon, risk adjustment, integer centavos | The allocation logic was described in the core flow but never specified as rules, so there was nothing for the agent to implement or for me to defend | Farid Pacheco Salum |
| 2026-10-27 | Specified rounding, bucket explanations and a fictional institution for the guide | The agent stopped and asked rather than inventing these; the answers are product decisions and belong in the source of truth | Farid Pacheco Salum |
| 2026-10-27 | Specified the guide's fictional screens, demo inputs, and that step 5 is in scope | The agent could not plan without them, and the scope boundary around confirmation was ambiguous | Farid Pacheco Salum |
| 2026-10-29 | Recorded the confirmed-amount rule and the fake destination placeholder | The agent refused to plan until both were in the source of truth, which is rule 1 working as intended | Farid Pacheco Salum |
| 2026-10-29 | Added a tie-break to the rounding rule | The 40/40 split has no uniquely largest bucket, so the remainder had no defined destination | Farid Pacheco Salum |
| 2026-10-29 | Capped the risk shift at the source bucket's balance | A 100% short split has nothing in long to move, so the shift had no defined behaviour | Farid Pacheco Salum |
| 2026-11-16 | Rewrote the User section after the first interview | I had assumed she was a beginner. She is an experienced investor who left her adviser, which changes the problem from "cannot start" to "has no one she trusts" | Farid Pacheco Salum |
| 2026-11-16 | Added Money rule 8, the projection rates | Step 6 of the core flow needed a rate per bucket and none was specified | Farid Pacheco Salum |
| 2026-11-16 | Added Money rules 9, 10 and 11 | The agent could not plan steps 1, 2 and 6 without them: what the purpose question does, whether the set-aside is recurring, and how the projection compounds | Farid Pacheco Salum |
| 2026-11-16 | Added Money rule 12, the input limits for step 1 | The agent stopped a fourth time: the spec said what the amounts mean but never what values are allowed | Farid Pacheco Salum |
| 2026-11-16 | Added Money rule 13, fixed-point growth factors | The agent found that Money rules 4 and 11 contradicted each other: rule 11 needs fractional monthly rates, rule 4 forbids floating point on money | Farid Pacheco Salum |