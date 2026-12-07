# Pricing review, December 2026

Written on 7 Dec 2026. It checks the price decided at Gate 5 (`pricing.md`, 9 Nov 2026) against what Pativ does today, what cafés in Armenia pay for similar tools, and what Pativ costs us to run. Nothing here is decided. The questions for the owner are at the end. Until the owner answers, `pricing.md` stays the price.

Exchange rate: 1 USD ≈ 360 ֏ (Central Bank of Armenia, 360.3 on 29 Oct 2026, via [cbonds](https://cbonds.pl/indexes/395/); today's rate wasn't found).

## 1. Short answer

**Keep 15,000 ֏ a month per location for the main plan. Don't raise it before a café has paid. Sell the two things that cost us time per café as 5,000 ֏ add-ons: the POS connection and "We do it for you".**

Why:

- Since 9 Nov the product does much more (list below). That makes 15,000 ֏ easier to defend, but it doesn't prove a café will pay more. No café has paid anything yet. The pilot's own test is whether 2 of 3 owners pay the founding price of 10,000 ֏ (`pilot-checklist.md`). A price raised before that is a guess.
- The new features mostly cost us nothing per café (reports, games, light/dark, suggestions). Two things do cost us time: connecting a café's POS (matching dishes, testing, fixing failed sends) and making changes for owners who don't want to do it themselves. Those are the add-ons.
- A café with iiko pays about 24,000 ֏ a month for it already. Pativ with the POS connection would be 20,000 ֏ on top, sold as "your waiters stop typing every order twice".

## 2. What Pativ does today

At Gate 5 the paid plan was: guest ordering, kitchen and waiter screens, Telegram alerts, a sales dashboard. Built since then (ADR-057 to ADR-106):

| Area | What was added | Costs us per café |
|---|---|---|
| Owner | Cost prices and menu engineering, busy hours, reports and CSV export (ADR-057, 073); weekly Telegram digest and a manager bot with buttons (ADR-069, 074) | Nothing |
| Guests | "Goes well with" suggestions on the menu and the order page (ADR-077, 080, 106); allergens, calories, "Chef's pick", filters (ADR-060, 082, 083); repeat orders and even bill split (ADR-060); waiting-room games with owner-set rewards (ADR-059, 075); light/dark (ADR-105); language switch in place (ADR-092) | Nothing |
| Staff | Ready-made waiter and kitchen logins (ADR-067); availability controls, "ingredient out", "can't make" (ADR-068, 076, 081); late-order and problem-table alerts (ADR-071, 084); staff sounds (ADR-088) | Nothing |
| POS | Accepted orders go into the café's iiko, Syrve or Poster, or any POS through a signed webhook (ADR-093) | Setup time: dish matching, a test order, follow-up on failed sends |
| Setup | Menu import from a photo with Gemini, in three languages | Our time to review it with the owner, once |

Two features matter most when talking price: the POS connection (it turns Pativ from "instead of your POS" into "on top of your POS", so cafés that already have iiko or Poster can now buy) and the suggestions (they're the one feature that can bring the café more money, not only save time).

## 3. What cafés in Armenia pay for similar tools

Checked on 7 Dec 2026 unless a row says otherwise. Many local vendors publish no prices; those rows say so.

| Product | Price a month | What it is | Source | Confidence |
|---|---|---|---|---|
| iiko, Armenian branch | 24,000 ֏ START, 38,500 ֏ PRO, 47,500 ֏ ENTERPRISE, per cash desk | Full POS and back office | [iikosoftware.am](https://iikosoftware.am/), checked 9 Nov 2026 (`pricing.md`) | Confirmed in Nov; not rechecked |
| Poster POS (international page) | $26 Mini, $44 Business, $62 Pro ≈ 9,400 / 15,800 / 22,300 ֏, billed yearly | POS; Business adds the waiter app and kitchen screen | [joinposter.com/en/pricing](https://joinposter.com/en/pricing) | Confirmed; we found no Armenian price list or dealer |
| Poster QR menu add-on | $7 ≈ 2,500 ֏ | View-only QR menu; ordering needs a higher plan | [joinposter.com](https://joinposter.com/en/tour/addons/qr-menu) | Confirmed |
| QR Menyu (Azerbaijan) | Free to 50 dishes; $6.47 ≈ 2,330 ֏ for everything | QR menu, ordering, waiter and kitchen screens | [qrmenyu.az](https://qrmenyu.az/en), 9 Nov | Confirmed in Nov; not sold in Armenia |
| MenuTiger (global) | $0 / $17 / $46 / $119 ≈ 0–42,800 ֏, no commission per order | QR menu; ordering limited by plan | [menutiger.com/pricing](https://www.menutiger.com/pricing) | Confirmed |
| Oddmenu | about $10 ≈ 3,600 ֏ | QR menu; used by about 11 Yerevan venues | [oddmenu.com](https://oddmenu.com/) | Indirect |
| GisMenu, Bonee (Yerevan) | Menu free (GisMenu); others not published | QR menus | `positioning.md` | Could not confirm |
| Mersoft, Norksys (Yerevan POS) | Not published | POS with HDM receipts | `positioning.md` | Could not confirm |
| r_keeper in Armenia | Not found | POS | — | Could not confirm |
| Delivery apps (Yandex Eda / Menu.am, Glovo, Buy.am) | Commission not published | Delivery | Glovo partner terms exist ([glovoapp.com](https://glovoapp.com/docs/hy/legal/terms-partners/)) but show no rate | Could not confirm. We have no Armenian source for the often-quoted 25–35 %; ask owners in the field visits |
| Card acquiring | About 0.5 % (ArCa) to 1.5 % per payment, with a monthly minimum of up to 4,600 ֏ in Yerevan | Bank terminals | [ACBA](https://acba.am/en/business/acquiring/check-machine-card-service), [Ameriabank terms (Apr 2026)](https://ameriabank.am/Portals/0/files/Business/pos/green/POS_Terms_and_Conditions_ed9__eng.pdf), [Ararat Bank](https://www.araratbank.am/en/more./278/) | Confirmed; bank rates differ |

What this says:

1. A plain QR menu is worth 0–3,600 ֏ a month. Keeping our menu plan free is right.
2. Ordering with kitchen and waiter screens costs 2,300 ֏ (QR Menyu, not in Armenia) to 15,800 ֏ (Poster Business, a full POS). 15,000 ֏ sits at the top of that range. We justify it with Armenian done properly, setup in person, Telegram, the POS connection and someone in Yerevan who answers, not with features alone.
3. iiko START at 24,000 ֏ per cash desk is what a Yerevan owner thinks "restaurant software" costs. Pativ with the POS add-on (20,000 ֏) stays below it.
4. Delivery apps aren't a comparison for in-hall service, but owners will ask. Pativ takes no cut of any order; the price is flat.

## 4. Pricing options

### Option 1. Keep everything as it is

Menu free; Service 15,000 ֏ (150,000 ֏ a year) with everything in it, POS connection and help included.

- Suits: the simplest message for the pilot.
- Against: POS setup and "we do it for you" are real hours per café, and the cafés that need them are the bigger ones that can pay. Giving them away means that after about 30 cafés support needs a second person (`go-to-market.md`), with no money set aside for it.

### Option 2. Main plan plus two add-ons (recommended)

| | Ճաշացանկ / Menu | Սպասարկում / Service |
|---|---|---|
| Price per location | Free | 15,000 ֏ a month, or 150,000 ֏ a year (two months free) |
| QR menu in hy / ru / en, import from a photo, stop list | Yes | Yes |
| Ordering from the table, waiter app, kitchen screens, Telegram, reports and CSV, suggestions, games | — | Yes |
| **Add-on: POS connection** (iiko, Syrve, Poster, webhook) | — | +5,000 ֏ a month |
| **Add-on: "We do it for you"** (menu, price, photo, table and staff-login changes within one working day) | — | +5,000 ֏ a month |

- First month free on Service and both add-ons. No card, no contract, no setup fee for the first 50 cafés.
- Founding cafés (first 10): unchanged, 10,000 ֏ a month for 12 months after the pilot. Add-ons at full price, so the founding deal stays one simple number.
- Suits: every café. A small café with no POS pays 15,000 ֏. A café with iiko or Poster pays 20,000 ֏. A busy owner who wants us to handle changes adds 5,000 ֏.
- Against: three prices to explain instead of one. Mitigation: the landing shows one price, and the add-ons are a single line under it.

### Option 3. Two plans

Service 15,000 ֏; Service Plus 22,000 ֏ with the POS connection, "We do it for you" and phone support at any time.

- Suits: cafés that like a single "everything" choice.
- Against: it bundles the help with the POS, though those are different cafés (a café with iiko often has a manager who edits the menu). It also adds a "which plan?" question to every sale.

### Rejected

- **Per table** (for example 1,000 ֏ a table): tables don't track value (a 6-table café with a terrace queue can be busier than a 15-table one), and the owner can't predict the bill.
- **Per order or a percentage**: it punishes the cafés that use Pativ most, and we'd have to count and invoice usage by hand until we have a payment provider (Stripe doesn't serve Armenia).
- **A setup fee**: setup in person is the reason to pick us over a free QR menu. Revisit after 50 cafés.
- **Raising the main price to 18,000–20,000 ֏ now**: there's no evidence yet. Revisit after the pilot, for new cafés only (existing cafés keep their price for 12 months, `pricing.md`).

## 5. What a café saves or earns

An example 12-table café with about 50 orders a day, 1,500 a month (the same assumptions as `costs.md`). These are estimates to replace with the pilot's numbers; the pilot measures them (`metrics.md`).

| | How | A month |
|---|---|---|
| Waiter time | About 60 % of orders come by QR (900). Each saves about 3 minutes of walking, writing and carrying a slip: 45 hours. A waiter earns about 126,000–269,000 ֏ gross a month ([Paylab](https://paylab.com/am/salaryinfo/tourism-gastronomy-hotel-business/waiter)), about 700–1,500 ֏ an hour | 32,000–69,000 ֏ of staff time. Not cash unless rotas change, but on a Friday one waiter covers more tables |
| No double typing (POS cafés) | 900 orders not retyped into iiko or Poster, about 1 minute each: 15 hours | 10,000–23,000 ֏ of staff time |
| Extra sales from suggestions | If 1 order in 20 adds one 1,000 ֏ item (a dessert or coffee; the price is an assumption) | +75,000 ֏ in sales, about 49,000 ֏ gross profit at a 65 % margin |
| Menu reprints | No reprint when a price changes. Example: 20 menus × 2,000 ֏, 3 times a year | About 10,000 ֏ |
| Fewer wrong orders | The guest types the order; sold-out dishes grey out at once | Not estimated |

In one line for an owner: **about one extra dessert a day pays for Pativ.** (30 desserts × 1,000 ֏ × 65 % margin ≈ 19,500 ֏, more than 15,000 ֏.)

The risk, stated plainly: one US study found QR menus *lowered* the average check by about 10 % because guests don't scroll the whole menu (`docs/00-research/video-notes.md`). That's why the dashboard shows the average check before and after, and why the waiter stays in the loop. If a pilot café's average check falls, we'll see it in the first month.

## 6. Our real cost per café

### Today, on free tiers: 0 ֏ per café

| Service (free plan) | Limit | One café uses | Runs out at | Source |
|---|---|---|---|---|
| Supabase: cached egress (dish photos) | 5 GB a month | ~1 GB | **~5 cafés** | [supabase.com/pricing](https://supabase.com/pricing) |
| Supabase: Realtime peak connections | 200 | ~17 on a Friday evening | ~11 cafés | [Realtime pricing](https://supabase.com/docs/guides/realtime/pricing) |
| Supabase: Realtime messages | 2 M a month | ~120,000 | ~16 cafés | same |
| Supabase: database | 500 MB | ~15 MB a month | ~3 cafés for 6 months | `costs.md` |
| Supabase: monthly active users | 50,000 | ~700 | ~70 cafés | `costs.md` |
| Supabase: pause after a week without activity; no backups | — | — | Not a problem for a café open daily; our nightly dump covers backups (ADR-050) | [supabase.com/pricing](https://supabase.com/pricing) |
| Gemini free tier | Set per model in AI Studio. Third parties report about 20 requests a day for the newest Flash models; not confirmed by Google | A few requests per menu import, once per café | Fine for a handful of imports a day. Prompts may be used by Google; the onboarding screen says so | [Google rate limits](https://ai.google.dev/gemini-api/docs/rate-limits), [forum](https://discuss.ai.google.dev/t/gemini-3-8-flash-free-tier-20-rpd-is-too-limited-for-practical-evaluation/180609) |
| Vercel Hobby | **Non-commercial, personal use only** | — | **The first café that pays** | [Vercel fair use](https://vercel.com/docs/limits/fair-use-guidelines), [Hobby plan](https://vercel.com/docs/plans/hobby) |

### Where paying becomes forced

1. **The first paying café (Vercel).** Vercel's terms allow Hobby only for non-commercial use, and they count a site that promotes a business as commercial. So charging a café means leaving Hobby. Strictly, a free pilot with real cafés is already close to that line. Vercel Pro is $20 a month (≈ 7,200 ֏).
2. **About 5 cafés (Supabase).** Photo egress runs out first, then Realtime connections at about 11. Supabase Pro is $25 a month (≈ 9,000 ֏). It also brings daily backups.

Together that's about 16,800 ֏ a month (`costs.md`), fixed, and it covers 20–30 cafés. **Two paying cafés at 15,000 ֏ cover it**, or two founding cafés at 10,000 ֏. From 10 cafés infrastructure is about 1,700 ֏ per café; from 50 it's about 820 ֏ (`costs.md`). Our own time for sales, setup and support costs far more than servers.

A free way round exists but isn't free of work. Cloudflare Workers' free plan and Netlify's free plan reportedly allow commercial use ([comparison, Sep 2026](https://flaviocopes.com/hosting-free-tiers/)). Moving there would keep hosting at $0, but it means moving the app and testing it again (Next.js on Workers runs through the OpenNext adapter, with a 100,000 requests a day limit). Dish photos could also move to free storage with no egress fee, which pushes the Supabase limit back. Both are engineering work, not a pricing decision, and we haven't tested either.

## 7. Questions for the owner

These involve money, so they're yours. Nothing changes until you answer.

1. **Price structure.** Option 2 (main plan 15,000 ֏ with two 5,000 ֏ add-ons), Option 1 (keep as is) or Option 3 (two plans)?
2. **Add-on prices.** 5,000 ֏ each for the POS connection and "We do it for you"? (You had 5,000 or 10,000 ֏ for "We do it for you".)
3. **Hosting when the first café pays.** (a) Vercel Pro and later Supabase Pro, about 16,800 ֏ a month together; or (b) first try a free host that allows commercial use, which takes engineering time and carries some risk. Also: should the pilot itself move off Vercel Hobby before it starts?

4. **Tablets.** For cafés without a kitchen screen, may we buy tablets and let cafés pay them back over 3 months (option C in section 8)? And should we lend one tablet to each pilot café? Each tablet is about 50,000 ֏ of our money up front.

After your answers, `pricing.md`, the landing pricing band and the pitch files are updated together.

## 8. Cafés without tablets

Added on 7 Dec 2026 at the owner's request. Pativ runs in any browser, so the hardware a café needs is small. Guests use their own phones. Waiters can use their own phones with the ready-made staff logins (ADR-067). The one thing most cafés lack is **a screen in the kitchen** (and a second at the bar if drinks are made separately, `onboarding-a-cafe.md`).

### What a kitchen screen costs in Yerevan

| Item | Price | Source (7 Dec 2026) | Confidence |
|---|---|---|---|
| Samsung Galaxy Tab A9, 8.7", Wi-Fi 4/64 GB | 43,900–44,900 ֏ | pixel.am, shop.viva.am (search results; both pages refused direct reading) | Indirect |
| Samsung Galaxy Tab A9+, 11", LTE 64 GB | 102,900 ֏ | [mobilecentre.am](https://www.mobilecentre.am/search/?searchData=Tab+A9) | Confirmed. A Wi-Fi-only 11" tablet should cost less; price not found |
| Desk stand | from about 2,500 ֏ | [mobilecentre.am holders](https://www.mobilecentre.am/category/holder/146/153/) | Indirect; a wall mount wasn't found |
| A spare phone, an old laptop or a smart TV with a browser | 0 ֏ | What the café already has | Works today |

**Working figure: about 50,000 ֏ for one kitchen screen with a stand.** About 100,000 ֏ if the café also wants one at the bar.

### Four ways to handle it

| | How | What the café pays | What it costs us | Risk to us |
|---|---|---|---|---|
| **A. Use what they have** | A spare phone, an old laptop or a TV browser in the kitchen | Nothing extra | Nothing | None. A small screen is harder for cooks to read |
| **B. The café buys it** | We name one model and help set it up | About 50,000 ֏ once, from a shop | Nothing | None |
| **C. Pay in parts with Pativ** (recommended for cafés with nothing) | We buy the tablet, and the café pays its cost back with the monthly invoice. After that the tablet is theirs | +17,000 ֏ a month for 3 months, then the normal price | About 50,000 ֏ up front per café, back within 3 months | Small: if a café leaves in the first 3 months, it pays the rest or returns the tablet |
| **D. Rent** | The tablet stays ours | +5,000 ֏ a month, minimum 12 months, deposit 20,000 ֏ | About 50,000 ֏ per café, paid back in about 10 months | Higher: grease and drops in the kitchen, and cafés close or change hands often (`video-notes.md`, A4) |

What a café with no tablet pays in each case, Service plan at 15,000 ֏:

| Month | A | B | C | D |
|---|---|---|---|---|
| Before starting | 0 | ~50,000 ֏ (shop) | 0 | 20,000 ֏ deposit |
| 1 (free month) | 0 | 0 | 17,000 ֏ | 5,000 ֏ |
| 2–3 | 15,000 ֏ | 15,000 ֏ | 32,000 ֏ | 20,000 ֏ |
| 4–12 | 15,000 ֏ | 15,000 ֏ | 15,000 ֏ | 20,000 ֏ |
| First year in total | 165,000 ֏ | ~215,000 ֏ | 216,000 ֏ | 225,000 ֏ + 20,000 ֏ deposit (returned) |

Recommendation: **keep the Pativ price the same with or without tablets.** Offer A first, B to cafés that can pay at once, and C to cafés that can't. Leave D out for now. It ties up the most of our money, the tablet sits in the riskiest room in the café, and it makes Pativ look like a hardware rental. For the pilot, lend the founding cafés one tablet each and take it back or sell it to them at cost afterwards.

This is a money decision. Options C and D, and lending tablets in the pilot, mean we spend about 50,000 ֏ per café before it pays, and under the free-only rule that needs the owner's approval. A and B cost us nothing.

## 9. Ready-to-paste Armenian text (if Option 2 is approved)

Not on the site yet. A native speaker should read it once before it goes live.

**Landing page, pricing band**

> **Ճաշացանկ** — անվճար, առանց ժամկետի։ QR ճաշացանկ՝ հայերեն, ռուսերեն և անգլերեն։ Այն պատրաստում ենք թղթային ճաշացանկի լուսանկարից։
>
> **Սպասարկում** — 15 000 ֏ ամսական մեկ սրճարանի համար կամ 150 000 ֏ տարեկան։ Պատվերներ սեղանից, մատուցողի և խոհանոցի էկրաններ, Telegram, հաշվետվություններ։ Առաջին ամիսն անվճար է՝ առանց քարտի և պայմանագրի։
>
> **Լրացուցիչ՝ 5 000 ֏ ամսական**
> — Կապ դրամարկղային համակարգի հետ (iiko, Syrve, Poster)․ պատվերն ինքն է անցնում POS, և մատուցողը երկրորդ անգամ չի մուտքագրում։
> — «Մենք կանենք»․ գրեք մեզ, և մեկ աշխատանքային օրում կփոխենք ճաշացանկը, գները, լուսանկարները կամ աշխատակիցների մուտքերը։
>
> **Առաջին 10 սրճարանը**՝ անվճար փորձնական շրջան, հետո 10 000 ֏ ամսական՝ մեկ տարի։

**Café pitch**

> Հյուրերը սկանավորում են սեղանի QR կոդը, ճաշացանկը բացում են իրենց հեռախոսով՝ հայերեն, ռուսերեն կամ անգլերեն, և պատվիրում են։ Պատվերը մի քանի վայրկյանում հասնում է խոհանոցի էկրանին, մատուցողը տեսնում է, թե որ սեղանն է կանչում, իսկ օրվա ամփոփումը ստանում եք Telegram-ով։ Ճաշացանկը մենք ենք պատրաստում ձեր թղթային ճաշացանկի լուսանկարից։ Եթե արդեն iiko կամ Poster ունեք, պատվերներն ինքնաբերաբար կանցնեն այնտեղ։ Ամսավճարը 15 000 ֏ է, առաջին ամիսն անվճար, առանց պայմանագրի։ Օրական մոտ մեկ լրացուցիչ աղանդերն արդեն ծածկում է այդ գումարը։
