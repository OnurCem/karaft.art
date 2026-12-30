# Karaft Art: Etsy policy compliance review

- Date: 2026-12-30 (Europe/Istanbul, UTC+3)
- Author: Researcher
- Scope: whether building, launching and running karaft.art can violate an Etsy policy or put the KaraftArt Etsy shop at risk of suspension (Onur's hard rule, decision-log 2026-12-30).
- Reviewed project files: plan/implementation-plan-rev3.md, architecture/adr/0001 to 0005, design/components.md, design/flows.md, design/source/karaft_art_claude_code_handoff.md (context), plan/tasks.md, decision-log.md, status.md, research/etsy-api-notes.md, research/etsy-listing-shape.json (checked only that it says synthetic values).
- This is a policy reading by a non-lawyer, not legal advice. Where Etsy's text is ambiguous, the item is marked RISK and the safe option is recommended.

## Sources read (all read on 2026-12-30)

| Key | Document | URL | How it was read | Version shown on page |
| :-- | :--- | :--- | :--- | :--- |
| S1 | Etsy API Terms of Use | https://www.etsy.com/legal/api | Live fetch | Last updated Nov 5, 2026 |
| S2 | Etsy Open API v3 docs home (Seller Apps, Commercial Access) | https://developers.etsy.com/documentation/ | Live fetch | not dated |
| S3 | Rate Limits | https://developers.etsy.com/documentation/essentials/rate-limits/ | Live fetch | not dated |
| S4 | Request Standards | https://developers.etsy.com/documentation/essentials/requests | Live fetch | not dated |
| S5 | Authentication (OAuth, redirect URIs) | https://developers.etsy.com/documentation/essentials/authentication | Live fetch | not dated |
| S6 | Help: How to Use Etsy's API | https://help.etsy.com/hc/en-us/articles/360025870013-How-to-Use-Etsy-s-API | Live fetch | not dated |
| S7 | Help: How to Save on Etsy Fees with the Share & Save Program | https://help.etsy.com/hc/en-us/articles/16981332744087-How-to-Save-on-Etsy-Fees-with-the-Share-Save-Program | Live fetch | not dated |
| S8 | Etsy's Share & Save Terms ("Program Terms") | https://www.etsy.com/legal/policy/etsys-share-save-terms-program-terms/1162874007996 | Live fetch failed (timeout; curl got 403). Read the Wayback Machine copy captured 2026-10-31: https://web.archive.org/web/20261031143000id_/https://www.etsy.com/legal/policy/etsys-share-save-terms-program-terms/1162874007996 | Last updated Feb 20, 2024 |
| S9 | Trademark Policy | https://www.etsy.com/legal/trademarks | Live fetch failed (timeout; curl got 403). Read the Wayback copy captured 2026-11-24: https://web.archive.org/web/20261124064452id_/https://www.etsy.com/legal/trademarks/ | Last updated Oct 20, 2022 |
| S10 | Trademark Policy - Examples | https://www.etsy.com/legal/trademarks-examples/ | Live fetch failed. Read the Wayback copy captured 2025-11-07: https://web.archive.org/web/20251107164144id_/https://www.etsy.com/legal/trademarks-examples | Last updated Oct 19, 2022 |
| S11 | Seller Policy | https://www.etsy.com/legal/sellers | Live fetch failed; read through the r.jina.ai reader copy of the live page | Last updated Oct 5, 2026 |
| S12 | Fees & Payments Policy | https://www.etsy.com/legal/fees | Live fetch not attempted directly; read through the r.jina.ai reader copy | Last updated Oct 5, 2026 |
| S13 | Off-Platform Transactions Policy | https://www.etsy.com/legal/policy/off-platform-transactions/1254654515806 | Live fetch failed; read through the r.jina.ai reader copy | Last updated Oct 5, 2026 |
| S14 | Pattern Policy | https://www.etsy.com/legal/pattern | Read the Wayback copy captured 2026-12-05: https://web.archive.org/web/20261205105758id_/https://www.etsy.com/legal/pattern/ | Last updated May 25, 2023 |
| S15 | Terms of Use | https://www.etsy.com/legal/terms-of-use | Live fetch failed; read the Wayback copy captured 2026-12-21: https://web.archive.org/web/20261221074109id_/https://www.etsy.com/legal/terms-of-use | Last updated Nov 23, 2026 |
| S16 | Privacy Policy | https://www.etsy.com/legal/privacy | Live fetch failed; read the Wayback copy captured 2026-12-30: https://web.archive.org/web/20261230105449id_/https://www.etsy.com/legal/privacy/ | Last updated Dec 29, 2026 |

Because S8, S9, S10, S14, S15 and S16 were read from archived copies, and S11, S12 and S13 through a reader copy, a change made on Etsy's live page after the capture date would not show here. Treat those as slightly lower confidence than the live reads.

## 1. Summary

- **No outright violation found.** The core design (a showcase site with no cart, where every purchase goes to the Etsy listing, no analytics, own palette, no Etsy logo) fits Etsy's rules. The plan already covers the API terms' six-hour freshness rule, the trademark notice, credential handling and keeping raw data out of git.
- **One launch blocker in the Share & Save Program Terms:** a participating seller's website must "clearly and conspicuously" display a website terms of use and a privacy policy. karaft.art has neither page in the plan, design or tasks. Add both before launch.
- **Main risks to settle before launch:** (a) the developer docs say Seller Apps do not permit "commercial use", and it is unclear whether a public shop website counts; (b) the API terms bar connecting the API with "any third-party advertising or marketing platform", which matters if Instagram/Meta catalog sync or pixels are ever added; (c) the footer notice is planned as "small muted text", while the API terms say "prominently"; (d) attribution of host-rewritten Share & Save listing links is still unconfirmed (a money issue, not a suspension issue); (e) the API terms' clauses on a support email, user terms and a 30-day withdrawal notice are written for apps other sellers use, and the plan assumes they don't apply.
- **Development practice:** Phase 1 already made live API calls, which is fine with an approved seller app. Any later checking of Share & Save links must use plain browser opens, never scripts, because automated access to etsy.com pages is prohibited without permission.
- Audit count: 31 PASS, 12 RISK, 0 VIOLATION (43 rows). 12 required changes are listed in section 4.

## 2. Rules checklist

Quotes are copied from the sources above. "Paraphrase" marks a close summary.

| ID | Rule | Source | Quote or paraphrase | Read |
| :-- | :--- | :--- | :--- | :--- |
| R-01 | Violating the API terms can cost API access or the developer account, including related accounts | S1 §1 | "Violation of these API Terms may result in immediate suspension or termination of your access to the Etsy API or your Developer Account (including related accounts)." | 2026-12-30 |
| R-02 | Don't use Etsy marks, trade dress or brand elements in a way that suggests endorsement or affiliation; don't use confusingly similar marks | S1 §1 | "You agree not to use Etsy's trademarks, logos, trade dress (including signature colors, layout and text), or other brand elements in any manner that could suggest an endorsement by or affiliation with Etsy." | 2026-12-30 |
| R-03 | Etsy's marks must be less prominent than your own branding; don't imply endorsement | S1 §1 | "Etsy's trademarks must appear less prominently than your own branding. When publicizing or sharing your Application, you are permitted to state that it was developed using the Etsy API, but you cannot imply that your Application is endorsed or certified by Etsy." | 2026-12-30 |
| R-04 | Show the exact trademark notice prominently | S1 §1 | "you must prominently display the following statement within your Application: \"The term 'Etsy' is a trademark of Etsy, Inc. This Application uses Etsy's API, but is not endorsed or certified by Etsy.\"" | 2026-12-30 |
| R-05 | Keep developer account details accurate and the account in good standing | S1 §2 | Paraphrase: it is your ongoing responsibility to keep Developer Account information accurate, true and complete, and in good standing by complying with the Terms and Developer Tools. | 2026-12-30 |
| R-06 | Protect API credentials | S1 §2 | "You are responsible for maintaining the security of your Etsy API credentials and your Developer Account." | 2026-12-30 |
| R-07 | Stay within rate limits; one key per application; don't create extra keys to get around limits | S1 §2 | "Each API key may only be used for a single Application, and each Application may only use its designated API key." / "Creating or attempting to create additional API keys to circumvent these limitations is strictly prohibited." | 2026-12-30 |
| R-08 | Rate limits are per key, per second and per day (sliding 24 h); exceeding returns 429 with retry-after; Etsy recommends caching and backoff | S3 | "Rate limits are applied at the API key level" / "If either limit is exceeded, an error status 429 is returned, along with the retry-after header." / "Implement Caching" / "exponential backoff". research/etsy-api-notes.md recorded response headers of 10 requests/second and 10,000/day for this app. | 2026-12-30 |
| R-09 | Every request sends the keystring and shared secret in x-api-key | S4 | "Your Etsy App API Key keystring and shared secret, separated by a colon (\`:\`)" | 2026-12-30 |
| R-10 | The app purpose, and any updates to the app, need Etsy's prior approval; before using it on your own shop it must be functional, tested, consistent with the approved purpose and compliant | S1 §3 | "You must submit the purpose of your Application (the \" Application Purpose\"), as well as any updates to the Application, for Etsy's prior approval" / "consistent with the Application Purpose submitted to and approved by Etsy, and compliant with all applicable Terms and Developer Tools." | 2026-12-30 |
| R-11 | Etsy may audit the app and require changes | S1 §3 | "Etsy reserves the right to review, test and conduct technical audits of your Application at any time" | 2026-12-30 |
| R-12 | Support email for Etsy sellers using the app | S1 §3 | "Your Application must include a monitored email address that Etsy sellers can use to contact your Application for support." | 2026-12-30 |
| R-13 | Enforceable user terms including a privacy policy, accepted by click-through, with a warranty disclaimer naming the developer | S1 §3 | "You will enter into enforceable terms, including a privacy policy, with your Application's users" / "including but not limited to a click-through or equivalent user experience." | 2026-12-30 |
| R-14 | Give 30 days' written notice before discontinuing the app | S1 §3 | Paraphrase: discontinue by giving at least thirty (30) days' prior written notice to Etsy and Etsy sellers using the Application. | 2026-12-30 |
| R-15 | No successful API call for six months may lead to suspension | S1 §3 | "If an Application has not made a successful call to the Etsy API for six (6) consecutive months, Etsy reserves the right to suspend such Application's access" | 2026-12-30 |
| R-16 | Personal information of Etsy members accessed via the API may be processed only as a service provider under application terms | S1 §4 | Paraphrase: with respect to personal information of Etsy Members accessed via the API, you act as a service provider to the seller and process it only to fulfil the services under the Application Terms. | 2026-12-30 |
| R-17 | The app, its content and API use must comply with laws and all Etsy policies, and not infringe third-party rights | S1 §5 | "You must ensure that your Application, its content, and your use of the Etsy API comply with all applicable laws and regulations ... and the Terms and all applicable policies" | 2026-12-30 |
| R-18 | Freshness: listing content no more than 6 hours old; other Etsy content no more than 24 hours old; don't cache or store longer than reasonably necessary | S1 §5 | "You will not display listing content more than six (6) hours older than the corresponding information on the Etsy Site or the Etsy Apps. You will not display any other Etsy content more than twenty-four (24) hours older than the content displayed on the Etsy Site or the Etsy Apps. Once you've accessed, stored, or displayed Etsy content, you will not cache or store it longer than is reasonably necessary to provide service to your Application's users." | 2026-12-30 |
| R-19 | Etsy members own the content they create | S1 §5 | "Etsy Members, not Etsy, own the content they create." | 2026-12-30 |
| R-20 | Don't circumvent Etsy checkout | S1 §5 (1) | "Attempt to replace or mimic Etsy's core functionalities, or circumvent the Etsy checkout process;" | 2026-12-30 |
| R-21 | Don't divert sales or drive traffic to external sites unrelated to Etsy | S1 §5 (2) | "Divert sales or migrate Etsy Members from Etsy, or drive traffic to external websites or services unrelated to the Etsy platform;" | 2026-12-30 |
| R-22 | Don't copy or mirror Etsy's look and feel or misrepresent affiliation | S1 §5 (3) | "Copy, resemble, or mirror the look and feel of the Etsy Site, the Etsy Services, or Etsy's trademarks or otherwise misrepresent your affiliation with Etsy;" | 2026-12-30 |
| R-23 | Don't facilitate unauthorized use of members' products, photos or designs | S1 §5 (6) | "Support, encourage, or facilitate the unauthorized downloading, copying, reproduction, or use of Etsy Members' products, photos or designs" | 2026-12-30 |
| R-24 | Don't burden the API unreasonably | S1 §5 (10) | "Excessively burden or impose an unreasonable burden on the Etsy API or Etsy platform;" | 2026-12-30 |
| R-25 | Don't connect the API with third-party advertising or marketing platforms; no spam | S1 §5 (15) | "Use the Etsy API for purposes of transmitting spam or other unsolicited marketing communications, or to connect with any third-party advertising or marketing platform;" | 2026-12-30 |
| R-26 | Request only the minimum data needed | S1 §5 (17) | "Request more than the minimum amount of data needed from the Etsy API to provide Etsy sellers with the intended Application;" (listed as prohibited) | 2026-12-30 |
| R-27 | Don't transfer or commercialize API access, credentials, or member content/data to a third party | S1 §5 (18) | "Transfer or commercialize your access to the Etsy API, your API credentials, or Etsy Member content or data to any third party;" | 2026-12-30 |
| R-28 | Don't manipulate or artificially inflate shop statistics, including viewership | S1 §5 (21) | "Engage in any practice that manipulates or artificially inflates any Etsy shop's statistics or engagement metrics, including but not limited to ratings, reviews and viewership;" | 2026-12-30 |
| R-29 | The app must not violate the Terms or Etsy policies | S1 §5 (23) | Paraphrase: developing an Application that violates the Terms or any of Etsy's policies is prohibited. | 2026-12-30 |
| R-30 | No automated systems or scraping of the Etsy Site, API or Etsy data unless Etsy authorizes it in writing | S1 §5 (24) | "Use or promote the use of automated systems or browser extensions to access, analyze, or scrape the Etsy Site, the Etsy API or any Etsy data, including but not limited to Etsy listings, shops, or user profiles, unless expressly authorized in writing by Etsy;" | 2026-12-30 |
| R-31 | Don't use the API to collect Etsy content for analytics, machine learning or AI training unless authorized | S1 §5 (25) | Paraphrase: using the API to collect or request Etsy content for analytics, machine learning, AI training, licensing or content removal is prohibited unless expressly authorized in writing. | 2026-12-30 |
| R-32 | After termination, stop using the API and Etsy data and remove Etsy branding | S1 §6 | Paraphrase: on termination you must immediately cease all use of the Etsy API and any Etsy data, and remove all Etsy branding and reference. | 2026-12-30 |
| R-33 | Seller Apps are for your own shop only; new apps are created as Seller Apps | S2 | "New apps are created as Seller Apps, for sellers building tools for their own shop." / "Seller App Access is for your own shop use only." | 2026-12-30 |
| R-34 | The developer docs table says commercial use is "Not permitted" for Seller Apps | S2 | Table row "Commercial use": Seller App "Not permitted"; Commercial Access "Permitted after approval". | 2026-12-30 |
| R-35 | Commercial Access review criteria (caching, distinguishing from Etsy, no scraping, trademark policy) | S2 | "Applications must follow the caching policies identified in Section 1 of the API Terms of Use." / "Applications must not sidestep the API to retrieve or post Etsy data. Screen-scraping is not allowed." (The section numbers cited there do not match the current API terms, where display/caching is §5.) | 2026-12-30 |
| R-36 | OAuth redirect URIs must be https and match the registered URL exactly (only relevant if OAuth is used) | S5 | "The URL must have the \`https://\` prefix or the request will fail." / "All \`redirect_uri\` parameter values must match a precise callback URL string registered with Etsy." | 2026-12-30 |
| R-37 | Seller apps: own shop data, usually approved within minutes | S6 | "Connect your own shop data to custom tools, automations, or workflows" / "Eligible sellers who register their app are usually approved within minutes" | 2026-12-30 |
| R-38 | Share & Save: share trackable links outside Etsy; shop links in the yourshopname.etsy.com format are eligible; listing links come from Share / Share listing | S7 | "Use Share & Save as part of your shop's marketing strategy to share trackable links outside of Etsy" / "links to your shop in the format of yourshopname.etsy.com are eligible for promotion." / "Links sent to buyers through Etsy Messages or placed in listing descriptions will not count towards Share & Save benefits." | 2026-12-30 |
| R-39 | Share & Save refunds apply to qualifying transactions from the URLs Etsy provides, shared on Authorized Channels, which include your own websites | S8 | "that originate from unique shop and listings URLs provided by Etsy (the \"URLs\") you share off of Etsy on Authorized Channels" / "\"Authorized Channels\" means your owned and operated social media pages, websites, blogs, emails, and such other communications, media and channels that have been accepted and approved by Etsy" | 2026-12-30 |
| R-40 | Share & Save URLs may not be shared on Etsy platforms | S8 | "URLs may not be shared or linked on the Etsy platforms, including the Etsy mobile apps." | 2026-12-30 |
| R-41 | Own purchases don't earn the refund | S8 | "You will not receive a Refund if you make a purchase from your own shop and then ask for a refund of the purchase." | 2026-12-30 |
| R-42 | No bidding on keywords with Etsy trademarks; no domains containing Etsy trademarks or variations; no Etsy name as subdomain or subfolder; no Etsy marks in hidden text or source code | S8 | "you agree that you will not bid on any keywords containing Etsy trademarks" / "You may not purchase domain names that have variations from Etsy's domain or misspellings in them ... or purchase any domains containing Etsy Trademarks" / "You are not permitted to use the Etsy name (including misspellings and variations) as a sub-domain or sub-folder" | 2026-12-30 |
| R-43 | No automatic redirects sending traffic; no pulling traffic away from Etsy (e.g. keyword stuffing) | S8 | "You are not permitted to send traffic through automatic redirects on a website page;" / "You are not permitted to engineer its site in such a manner that it pulls internet traffic away from the Etsy Site, including without limitation, \"keyword stuffing\"" | 2026-12-30 |
| R-44 | Don't suggest affiliation with Etsy; follow the Trademark Policy | S8 | "You are not permitted to use Etsy's brand in a manner that suggests an affiliation, association, or brand partnership, or in a manner otherwise inconsistent with Etsy's Trademark Policy" | 2026-12-30 |
| R-45 | Website duties under Share & Save: keep URLs up to date with what is offered on Etsy; accurate, lawful content; comply with laws | S8 | "Ensure all URLs are up to date with what is offered on Etsy; Ensure the accuracy and appropriateness of materials and content posted on your site;" | 2026-12-30 |
| R-46 | The website must clearly and conspicuously display a website terms of use and privacy policy | S8 | "your website clearly and conspicuously displays a website terms of use and privacy policy (\"Legal Notices\")." | 2026-12-30 |
| R-47 | Etsy may audit, warn, suspend or remove from the program for breaches or fraudulent activity | S8 | "If Etsy believes that you have breached these Program Terms or that you have engaged in fraudulent activity, it may take any steps it deems appropriate, such as: (i) issue a warning; (ii) conduct an investigation; (iii) suspend your account; (iv) terminate your account from participation in the Program; or (v) withhold Refunds." | 2026-12-30 |
| R-48 | Sharing your Etsy shop URL is expressly allowed | S9 | "DO freely share your Etsy shop URL." | 2026-12-30 |
| R-49 | Don't use official Etsy logos without prior written approval | S9 | "We do not permit these uses of our marks without written prior approval from Etsy." | 2026-12-30 |
| R-50 | Don't use "Etsy" in a company or domain name; don't mimic Etsy's look and feel | S9 | "we don't allow the use of the \"Etsy\" trademark as part of your shop or company name, and also don't allow the registration, ownership, or use of a domain name containing the \"Etsy\" trademark." / "DON'T create content that mimics or uses our site's look-and-feel." | 2026-12-30 |
| R-51 | Sites and apps using Etsy data or APIs must make clear, visually and in text, that the site is run by you, not Etsy | S10 | "Applications, Web Services, Websites, or Code using Etsy Data Feeds, or APIs: Always comply with all applicable Terms of Use . Always make it clear both visually and in text that your site is run by you and is not run by Etsy." | 2026-12-30 |
| R-52 | Sellers must not facilitate off-platform transactions, or manipulate clicks, carts or sales | S11 §1.c | "6. Not facilitate off-platform transactions" / "7. Not create duplicate shops or take any other action (such as manipulating clicks, carts or sales) for the purpose of shilling, manipulating search or circumventing Etsy's policies." | 2026-12-30 |
| R-53 | Shop content and item representation must be accurate and honest | S11 §1.c | "Ensure your shop content, such as any text, photos or videos used to represent yourself, your shop or your listings, abide by Etsy's policies" / "Accurately represent your items" ; §1.d.6: "Be honest in your pricing and promotions." | 2026-12-30 |
| R-54 | Sellers must protect members' personal information; buyer data may be used only for Etsy-related communications or transactions | S11 §2.b | "You are responsible for protecting members' personal information you receive or process" / "This information may only be used for Etsy-related communications or for Etsy-facilitated transactions." | 2026-12-30 |
| R-55 | Etsy may suspend a shop or account for Terms violations | S11 §3.d; S15 | S11: "we may deactivate Your Content to some or all users, or suspend or terminate your account (and any accounts Etsy determines are related to your account)" | 2026-12-30 |
| R-56 | Moving a transaction off Etsy is strictly prohibited; no directing purchases to a personal website; no contact sharing to complete a sale off Etsy; no off-platform incentives; no QR codes directing members off Etsy | S12 §2; S13 | S12: "any action to move a transaction off the Etsy platform is strictly prohibited by Etsy." S13: "Instructing a member to purchase an item through an off-platform destination, such as a personal website, social media shop, or another online marketplace" / "We don't allow using a QR code to direct members off Etsy." | 2026-12-30 |
| R-57 | Pattern is Etsy's own standalone-website tool; its domain rules also bar Etsy trademarks without permission | S14 | "Pattern by Etsy allows you to grow your brand by creating a standalone website that will appear outside the Etsy marketplace." / "our Trademark Policy (so it may not use any trademarks owned by Etsy without our permission)." | 2026-12-30 |
| R-58 | No automated bots to access, crawl or scrape Etsy pages without permission; API use follows the API Terms | S15 | "You agree not to use automated bots to access, scan, crawl, scrape, or spider any page of the Services ... without our express permission." / "If you want to use our API, please follow our API Terms of Use ." | 2026-12-30 |
| R-59 | Privacy duties for API users are set out in the Seller Policy and API Terms | S16 §8 | "If you are a Seller on our Services or if you use Etsy's API , you may receive certain information and will have legal obligations with respect to certain information. Your privacy responsibilities are laid out in the Etsy Seller Policy and the Etsy API Terms of Use ." | 2026-12-30 |

## 3. Audit

Verdicts: PASS = consistent with the rules read; RISK = gap, ambiguity or launch dependency that could cause a breach or lost benefit; VIOLATION = contradicts a rule.

| # | Part of the project | Verdict | Rules | Why |
| :-- | :--- | :--- | :--- | :--- |
| A-01 | Plan intro and §1: static catalog, every buy action goes to Etsy, no cart/checkout | PASS | R-20, R-21, R-52, R-56 | The site sends buyers to Etsy; nothing sells off Etsy or moves a transaction off Etsy. |
| A-02 | Plan §2 data sources: download listing images and video from the API and serve them locally | PASS | R-19, R-23 | The photos and videos are Karaft Art's own member content, reused by the owner on the owner's site. Don't reuse other sellers' media. |
| A-03 | Plan §2 "Commit synthetic test data only. Keep raw responses out of repository files, public CI caches and logs." | PASS | R-18, R-27 | Keeps Etsy data out of the public repo. |
| A-04 | Plan §2 sync: public endpoints with x-api-key, about 3 requests per hourly sync | PASS | R-07, R-08, R-09, R-24, R-26 | Far below the 10/s and 10,000/day limits recorded in research/etsy-api-notes.md; requests only listing data with Images and Videos. |
| A-05 | Plan §2 sync failure handling: rate limits and timeouts make the sync incomplete, no freshness renewal | PASS | R-08, R-18 | A failed sync cannot extend stale content. Add explicit backoff on 429 (change C-09). |
| A-06 | Plan §2 Share & Save links: production requires a verified link; derived host rewrite only after attribution is confirmed | RISK | R-38, R-39 | The format matched the seller's copied link for one listing (research/etsy-api-notes.md). Nothing read says a derived link breaks a rule, but if it is not attributed the shop only loses the refund. Keep it unapproved until confirmed, as planned. |
| A-07 | Plan §2 sold-out behaviour and ADR 0003: sold-out pages stay, retired pages redirect to the category on karaft.art | PASS | R-43, R-45 | Redirects stay on karaft.art and go to a category page, not away from Etsy; pages are removed when a listing is withdrawn, keeping URLs current. |
| A-08 | Plan §2 production refresh: hourly sync, six-hour host-level expiry, editorial fallback without API content | PASS | R-15, R-18 | Matches the six-hour listing rule and keeps the app active. Depends on Phase 8 being built and tested before launch. |
| A-09 | Plan §2 step 5: guarded routes, no-store, private release objects, no alternate public URLs | PASS | R-18 | Prevents stale Etsy content being served from caches or preview URLs. |
| A-10 | Plan §2 step 6: keep one private snapshot and live release; daily cleanup of expired data | PASS | R-18 | Storage limited to what operating the catalog needs. |
| A-11 | Plan §3 R5: "Seller apps have a light approval." | RISK | R-10, R-33, R-34 | Approval is quick, but the purpose still needs approval (R-10), and the docs table says Seller App commercial use is "Not permitted" (R-34). See C-03. |
| A-12 | Plan §3 R6: OAuth callback https://karaft.art/oauth/callback | PASS | R-36 | Consistent with the https and exact-match rules. research/etsy-api-notes.md found OAuth is not needed for the sold-out archive. |
| A-13 | Plan §3a freshness and storage mapping | PASS | R-18 | Correctly states the six-hour rule and bounded storage. |
| A-14 | Plan §3a and Phase 4 / T-011: trademark notice "in small text" / "small muted text" in the footer | RISK | R-04, R-51 | The wording is right, but the API terms say "prominently display". Small muted text may not count as prominent. See C-04. |
| A-15 | Plan §3a branding: plain-text "Buy on Etsy", no Etsy logo, no Etsy orange, own palette | PASS | R-02, R-03, R-22, R-49, R-50 | design/components.md §1 also says "No Etsy orange anywhere". |
| A-16 | Plan §3a: clauses on support email, user terms/privacy policy and withdrawal notice "don't fit a site whose only API user is your own shop" | RISK | R-12, R-13, R-14 | Probably written for apps used by other sellers, but the text does not say so. Adding the legal pages required by R-46 and a contact address covers most of this cheaply. See C-01, C-05. |
| A-17 | Plan §3a app purpose approval; §8 step 2 purpose description | PASS | R-10 | Accurate description. Any later new use (webhooks, feeds to other platforms) needs approval first. |
| A-18 | Plan §3a credentials in .env and GitHub secrets; §8 "never in chat or git" | PASS | R-06, R-27 | Also keep the secret out of client bundles, logs and PR output (checklist item). |
| A-19 | Plan §6 D6: no on-site analytics | PASS | R-25, R-31, R-54 | Avoids connecting API-derived data to marketing or analytics platforms. |
| A-20 | Plan Phase 7 / T-022: Product JSON-LD with offer URL from the Share & Save link; sitemap | PASS | R-43, R-45 | Structured data is not hidden keyword text; keep descriptions accurate. |
| A-21 | Plan Phase 8 launch validation and acceptance checks (freshness, retries, sold-out archive, Share & Save) | PASS | R-10, R-18, R-39 | Good gates. Add checks for legal pages, notice prominence and link behaviour (C-01, C-04, C-07). |
| A-22 | Plan: no terms-of-use or privacy-policy page anywhere (routes §1, phases, tasks T-001 to T-024) | RISK | R-46, R-13 | R-46 requires both on the website of a Share & Save participant, and the shop is enrolled (research/etsy-api-notes.md). Launch blocker. See C-01. |
| A-23 | ADR 0001 content loader; snapshot never committed; fixtures synthetic | PASS | R-18, R-27 | Consistent. |
| A-24 | ADR 0002 overlay model; care claims only when verified | PASS | R-45, R-53 | Supports accurate content. |
| A-25 | ADR 0003 publication states; private listings never published | PASS | R-18, R-45 | Only public, current states are shown. |
| A-26 | ADR 0004 hosting on Cloudflare Workers with private R2 (Proposed) | PASS | R-18, R-27 | Storing the seller's own data with its hosting provider to run the site is normal operation, not commercializing data. Keep release storage private, as planned. |
| A-27 | ADR 0005 test strategy: no live network in tests | PASS | R-07, R-24 | Tests don't consume quota or hit Etsy. |
| A-28 | design/components.md header/footer: "Visit Etsy Shop", "Etsy Shop" text links; logo is the shop's own "kARafT" mark | PASS | R-02, R-48, R-49 | Text mentions and shop links are allowed; no Etsy logo. |
| A-29 | design/components.md Button: "Buy on Etsy" with target="_blank" rel="noopener" | PASS | R-43 | A normal link opened by the visitor, not an automatic redirect. Don't add meta refresh, JS redirects or link shorteners/redirect services (C-07). |
| A-30 | design/flows.md intro: every purchase action leaves to the verified Share & Save URL | PASS | R-20, R-39, R-56 | Directs buyers to Etsy. |
| A-31 | design/flows.md §2.3 micro-copy "Secure checkout & shipping handled via our Etsy shop." | PASS | R-44, R-51 | Factual, doesn't imply endorsement. |
| A-32 | design/flows.md footer links include Instagram | PASS | R-21 | An Instagram profile link is not a sales channel in the design. Don't add links to any off-Etsy shop or payment page. |
| A-33 | design/flows.md: no terms or privacy page in screens or secondary screens | RISK | R-46 | Same gap as A-22. |
| A-34 | design/source handoff md line 77: "assets/ Original Etsy logo SVG/PNG + favicon" | RISK | R-49 | Read as the shop's own logo file, but the wording could lead an agent to add an Etsy logo. Clarify (C-10). |
| A-35 | design/source handoff md line 3 and 13: shop link https://www.etsy.com/shop/KaraftArt | RISK | R-38, R-39 | Not the Share & Save format (karaftart.etsy.com). The plan already uses karaftart.etsy.com; make sure implementation follows the plan, not the handoff (C-08). |
| A-36 | research/etsy-api-notes.md: live read-only API calls with the key, raw responses not saved | PASS | R-06, R-18, R-26 | Minimal read-only use. |
| A-37 | research/etsy-api-notes.md open item 2: compare derived links with links copied from Share listing | RISK | R-30, R-58 | Copying links by hand in Shop Manager is fine. Don't script or automate requests to etsy.com pages or follow redirects with a script to check links (C-06). |
| A-38 | research/etsy-listing-shape.json: synthetic values | PASS | R-18 | No raw data committed, per its own description. |
| A-39 | plan/tasks.md T-004: fixtures must not match real listing IDs or URLs | PASS | R-18 | Good. |
| A-40 | plan/tasks.md T-007: sync tested only against mocked responses | PASS | R-07, R-24 | Good. |
| A-41 | plan/tasks.md T-018 acceptance: CTA "links to its Etsy URL" | RISK | R-38, R-39 | On fixtures this is fine, but the wording should say the verified Share & Save URL, so production never ships the plain API URL as the buy link (C-08). |
| A-42 | plan/tasks.md T-011: exact trademark sentence in the footer of every page | RISK | R-04 | Checks presence, not prominence (C-04). |
| A-43 | Future operations: testing buy links, Instagram promotion, possible ads | RISK | R-28, R-41, R-42, R-52 | Seller or team purchases through own links earn no refund (R-41); repeated self-clicks could look like manipulating clicks or viewership. Paid search must not bid on "Etsy" keywords (R-42). |

## 4. Required changes

1. **C-01 Add website terms of use and privacy policy pages** (R-46; also helps R-13). Add routes (e.g. /terms/ and /privacy/), footer links on every page, and a Phase 8 launch check that both exist and are linked. Owner: Orchestrator to get Onur's approval of the text; Architect-Planner to add a task. Applies to plan §1, Phase 4, Phase 8; design/flows.md §2.5.
2. **C-02 Keep D6 (no analytics, pixels or marketing tags)** and record that any future Instagram/Meta catalog feed, pixel or marketing integration needs a compliance check first, because R-25 bars connecting the API with third-party advertising or marketing platforms and R-31 bars API use for analytics. Plan §6 D6; decision-log.
3. **C-03 Confirm Seller App eligibility for a public website** (R-10, R-33, R-34). Ask Onur to confirm the registered app's approved purpose covers "displays my own shop's listings on my website", and, if unsure, ask Etsy (developer support) whether a seller's own public showcase site is permitted under Seller App access, given the docs table says commercial use is "Not permitted" for Seller Apps. Plan §3 R5, §8.
4. **C-04 Make the trademark notice prominent** (R-04, R-51): exact API-terms wording, on every page including the fallback and 404, legible (not lower contrast than other footer text, not hidden). Update plan §3a, Phase 4, T-011 acceptance, design/components.md Footer.
5. **C-05 Provide a monitored contact address** for the site (R-12), e.g. on the privacy/terms pages, unless Etsy confirms it is not needed for a single-seller site.
6. **C-06 No automated access to etsy.com pages** (R-30, R-58): Share & Save link checks and redirect checks are done by a person in a normal browser, or by comparing strings already supplied by the seller. Add to research/etsy-api-notes.md follow-up and Phase 1/Phase 8 checks.
7. **C-07 Links to Etsy must be plain links** (R-43): no automatic redirects, meta refresh, JavaScript redirects, link shorteners or click-tracking redirect services in front of Etsy links; no QR codes that send people off Etsy (R-56). Add to Phase 8 launch checks.
8. **C-08 All Etsy links use the Share & Save format in production** (R-38, R-39): header, footer, 404, empty-collection line and buy buttons use https://karaftart.etsy.com links; never the handoff's www.etsy.com/shop/KaraftArt for production. Update T-018 acceptance wording to "verified Share & Save URL"; note in design/source handoff context.
9. **C-09 Handle 429 with backoff** (R-08): the sync respects retry-after or uses exponential backoff with a small retry cap, and never retries in a tight loop. T-007.
10. **C-10 Clarify logo wording** (R-49): "Original Etsy storefront logo" in the handoff and design/components.md Header means Karaft Art's own shop mark; no Etsy logo or Etsy-styled mark anywhere, including favicons and OG images.
11. **C-11 Operating rules for Onur** (R-28, R-41, R-42, R-52): don't buy from your own shop through Share & Save links to test them; don't click own links repeatedly; if running paid search, don't bid on keywords containing "Etsy". Record in the launch/operations notes.
12. **C-12 Keep content accurate and current** (R-45, R-53): prices, availability and descriptions on karaft.art must match Etsy (already enforced by the sync and freshness gate); editorial claims (care, materials, origin) stay verified, as planned.

## 5. Per-PR compliance checklist (for Quality)

Apply to every pull request; mark each item pass / fail / not applicable.

1. No API keystring, shared secret, OAuth token or .env content in code, fixtures, logs, snapshots, CI output or the PR description.
2. No raw Etsy API responses or real listing data committed; fixtures are synthetic and match no real Karaft Art listing ID or URL.
3. No live Etsy API calls in tests or CI; no automated requests to etsy.com pages (no scraping, scripted link or redirect checks).
4. Every link to Etsy is a plain anchor to an etsy.com or karaftart.etsy.com URL; no meta refresh, JavaScript redirect, shortener or redirect service; no QR code leading off Etsy.
5. Production buy links and shop links use the Share & Save format (karaftart.etsy.com); no plain www.etsy.com/shop link in production paths.
6. No cart, checkout, payment link, "buy direct", discount-for-ordering-elsewhere, or contact-to-order wording; no link to an off-Etsy shop.
7. No Etsy logo, Etsy orange or Etsy-like layout; "Etsy" appears only as text, less prominent than Karaft Art branding; nothing implies Etsy endorsement.
8. The exact notice "The term 'Etsy' is a trademark of Etsy, Inc. This Application uses Etsy's API, but is not endorsed or certified by Etsy." is present and legible in the footer of every page the PR builds.
9. Once added, the terms of use and privacy policy links appear in the footer of every page.
10. No analytics, tracking pixels, tag managers or marketing-platform integrations added.
11. Listing content shown comes from the snapshot/loader path that is subject to the freshness gate; no Etsy-derived content hard-coded into pages, fallback or assets with long cache lifetimes.
12. Prices, availability and titles rendered match the snapshot; care and material claims render only when verified.
13. Sync changes keep request volume small, treat 429/timeouts as failures without renewing freshness, and use backoff.
14. Domain, subdomains and paths contain no "Etsy" or variant; no hidden keyword text stuffed with "Etsy".

## 6. Uncertainties

- Live etsy.com/legal pages other than the API Terms could not be fetched (timeouts, and 403 via curl). Share & Save Terms, Trademark Policy, Trademark Examples, Pattern Policy, Terms of Use and Privacy Policy were read from Wayback Machine copies (capture dates in the sources table); Seller Policy, Fees & Payments and Off-Platform Transactions were read through a reader copy. Later live changes would not be reflected.
- The Share & Save Program Terms copy shows "Last updated on Feb 20, 2024". The help article mentions a holiday promotion (Oct 20 to Jan 4) with separate promotion terms, which were not read.
- "Commercial use: Not permitted" for Seller Apps (S2) is not defined on that page. Whether a seller's own public website is "commercial use" is unresolved; see C-03.
- Whether R-12, R-13 and R-14 (support email, user terms with click-through, withdrawal notice) apply to a site used only by its own seller is not stated by Etsy.
- What "prominently" means for the trademark notice is not defined.
- Whether host-rewritten listing links (karaftart.etsy.com/listing/...) receive Share & Save attribution is unconfirmed; no rule read prohibits the format.
- The Etsy Terms of Use were read for automation, scraping and trademark points only, not in full.
- Etsy's Intellectual Property Policy and Advertising & Marketing Policy were not read.

## 7. Worth a look later

- Turkish and EU/UK website legal notice requirements (company details, consumer information, cookie rules) for the new terms and privacy pages.
- Etsy holiday Share & Save promotion terms and whether they change link rules.
- Accessibility and structured-data requirements (Google) for product pages, separate from Etsy policy.
- Whether Etsy offers webhooks for seller apps, and whether enabling them changes the approved app purpose.
