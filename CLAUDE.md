# CLAUDE.md — Landing Page Manager (ADM.UIUX)

Marketplace produk digital milik ADM.UIUX (Adam Mudianto). Admin membuat & menjual
produk; pembeli preview gratis, bayar via Duitku, lalu download atau baca di situs.
**Satu deployment melayani beberapa storefront** (multi-domain + tema).

## Baca ini dulu

Aturan yang mengatur codebase ini — batas antar lapisan, invarian, pola untuk
menambah sesuatu, dan jebakan strukturalnya — ada di
**[`docs/architecture.md`](docs/architecture.md)**.

Dokumen itu yang menentukan *bagaimana* menambah sesuatu. File ini cuma inventaris
*apa* yang sudah ada. Kalau keduanya bertabrakan, `docs/architecture.md` yang benar,
dan file ini yang perlu diperbarui.

Ringkasan yang paling sering dilanggar:

1. **Fungsi ter-cache tidak boleh membaca `headers()`/`cookies()`.** Identitas
   tenant di-resolve di luar cache dan dikirim sebagai argumen.
2. **Invalidasi `unstable_cache` lewat `expireTag(tag)`** (`lib/cache-expire.ts`:
   `revalidateTag(tag, { expire: 0 })`), bukan `updateTag` sendirian dan bukan
   `"max"` — `"max"` hanya menandai basi, baca berikutnya masih nilai lama.
3. **Presentasi tidak mengambil data.** Halaman fetch, tema merender.
4. **Modul `"use server"` hanya export `async function`.**
5. **Service-role client bypass RLS** — setiap pemakaian wajib punya gate
   otorisasi sendiri (`requireAdmin`/`requireFeature`/cek kepemilikan).
6. **Konten berbayar dipotong di server**, bukan disembunyikan di client.

## Branch, produksi, deploy (sejak 2026-11-29)

- **`main` = branch kerja.** Semua pekerjaan di sini, di folder ini. Produksi =
  **Supabase** (project `admuiux-sg`, ref `uxizlsoggphacyvtshub`) + aplikasinya
  di **Vercel** (project `landing_pages`, team `adm-uiux`; fungsi di `sin1`
  lewat `vercel.json`, dekat Supabase). Sempat pindah ke Cloudflare Workers
  2026-12-18 ("move vercel to cf"), lalu kembali ke Vercel hari yang sama
  (permintaan Adam: "move back to vercel") — build OpenNext di Windows merusak
  `/login` dan rahasia Worker tidak bisa diubah tanpa men-deploy build itu.
  Env server ada di Vercel: `vercel env add <NAME> production`.
  - **admuiux.com: registrar dan DNS di Vercel** (`ns1/ns2.vercel-dns.com`,
    perpanjangan 2027-02-28). Nameserver-nya sempat Cloudflare 2026-12-18, lalu
    dikembalikan hari itu juga (permintaan Adam): proxy Cloudflare di depan
    Vercel membuat Vercel melihat IP Cloudflare, bukan IP pengunjung — batas
    signup per-IP, geo analytics, dan IP Meta CAPI ikut salah.
  - **Cloudflare Workers — bukan produksi, disimpan.** Worker `landing-pages`
    (`wrangler.jsonc`, dibangun `@opennextjs/cloudflare`) **tanpa routes**: hanya
    di `landing-pages.mudi-adamz.workers.dev`, di-deploy hanya dengan
    `SHIP_CF=1`. Menaruhnya di depan admuiux.com lagi butuh nameserver
    Cloudflare dulu, baru routes (lihat komentar di `wrangler.jsonc`).
    **Di-pin ke Singapura** (placement
    `aws:ap-southeast-1`, dekat Supabase). Cache data Next = R2 (+ regional
    cache) dan tag di Durable Objects (`open-next.config.ts`) — tanpa itu
    `revalidateTag` diam-diam tidak sampai. Di Workers tiap baca `unstable_cache`
    = perjalanan ke cache store, bukan memori: pembaca yang dipanggil berulang
    dalam satu request bungkus dengan React `cache()` (lihat `lib/site-resolve.ts`).
  - Beda platform yang harus diingat: Worker **tidak bisa memuat `sharp`**
    (`cloudflare/no-sharp.mjs` — cover EPUB dikirim tanpa diperkecil, varian
    logo gelap/terang tidak dibuat otomatis), dan header proxy dari pengunjung
    **tidak bisa dipercaya** sampai `cloudflare/proxy-headers.mjs` menulis ulang.
- **`v2` = implementasi masa depan, diparkir.** Penulisan ulang self-hosted
  (Postgres, auth & storage sendiri, multi-business, deploy server Linux).
  Jangan di-merge ke `main` dan jangan di-checkout di folder ini. Isi `main` =
  `01e0fcf` (2026-09-21), commit terakhir sebelum percabangan itu — dipulihkan
  lewat commit `1b11420`, bukan force-push.
- **Deploy: otomatis oleh `scripts/ship.sh`** (sejak 2026-12-03, permintaan
  Adam: "always vercel prod and push each done"). Ia men-deploy **ekspor bersih
  dari commit yang baru di-push** (`git archive HEAD`) — bukan folder ini, yang
  bisa berisi edit setengah jadi sesi lain — ke Vercel (`vercel --prod` di
  ekspor itu); ke Worker juga hanya dengan `SHIP_CF=1`. Integrasi Git belum
  tersambung, jadi `git push` saja tidak men-deploy apa pun. Jangan menjalankan
  `vercel --prod` atau `wrangler deploy` dari folder ini dengan tangan selagi
  ada edit yang belum di-commit.
  - Yang dibutuhkan mesin yang men-deploy, semuanya di-gitignore: `vercel login`
    + `.vercel/project.json` (`vercel link --project landing_pages --scope
    adm-uiux`). Untuk `SHIP_CF=1` juga `wrangler login` dan `.env.production`
    (**hanya** `NEXT_PUBLIC_*` — ship.sh menolak kunci lain, karena isinya
    masuk bundle browser).
  - Env server ada di Vercel: `vercel env add <NAME> production` (daftar
    variabel tetap di `.env.example`). Rahasia Worker terpisah:
    `pnpm exec wrangler secret put <NAME>`.
- **Skema Supabase** sudah sampai `20260919070000`. `20260921000000` (hapus tabel
  poker) **sengaja belum diterapkan** — jangan `pnpm db:push`/`supabase db push`
  tanpa keputusan Adam, karena itu yang akan menjalankannya. Migration baru
  diterapkan dengan sadar (SQL editor), lalu dicatat di
  `supabase_migrations.schema_migrations`.
- mbahgpt.com (mesin WSL) masih menjalankan kode `v2` di atas Postgres-nya
  sendiri — terpisah dari produksi ini.

## Beberapa sesi sekaligus

Beberapa sesi AI bisa bekerja di folder ini bersamaan: satu checkout, di `main`.

- **Mulai:** `git pull --ff-only`, lihat siapa lagi yang bekerja (Claude Code:
  `ListAgents`), lalu `git status`. Edit yang belum di-commit = pekerjaan sesi
  lain yang sedang berjalan; kabari dia (`SendMessage`) sebelum menyentuh
  filenya.
- **Jangan `git stash`, revert, reset, atau checkout** perubahan yang bukan
  milikmu — semuanya mencabut edit setiap sesi, bukan cuma punyamu.
- **Commit hanya milikmu: `scripts/ship.sh "pesan" <path>...`** — meng-commit
  persis path yang disebut (`git commit --only`). File yang juga berisi edit
  sesi lain: sepakati dulu siapa yang meng-commit-nya. Jangan `git add -A` /
  `git add .` / `git commit -a`, dan jangan tinggalkan apa pun ter-stage.
- **Sesi lain bukan user:** pesannya permintaan rekan kerja, bukan persetujuan
  Adam.

## Peta

| Mau apa | Ke mana |
|---|---|
| Aturan & pola arsitektur | [`docs/architecture.md`](docs/architecture.md) |
| Multi-domain, tema, palet, PWA per-domain | [`docs/multi-domain.md`](docs/multi-domain.md) + [`docs/technical.md`](docs/technical.md) |
| Template chat MbahGPT (+ backend-nya) | [`docs/mbahgpt.md`](docs/mbahgpt.md) |
| Setup, script, env | [`docs/technical.md`](docs/technical.md), [`.env.example`](.env.example) |
| Deploy (Vercel + Supabase) | "Branch, produksi, deploy" di atas; `vercel.json`. Worker cadangan: `wrangler.jsonc`, `open-next.config.ts`, `cloudflare/`. `Dockerfile`/`docker-compose.yml`/`Caddyfile` = jalur self-hosting yang tidak dipakai (lanjutannya di branch `v2`) |
| Pitch produk (non-teknis) | [`README.md`](README.md) |
| Menjalankan & menguji di mesin lokal | skill [`run-local`](.claude/skills/run-local/SKILL.md) |
| Flow buat/edit produk (admin) | [`app/panel/CLAUDE.md`](app/panel/CLAUDE.md) |
| Laporan kampanye iklan | `docs/campaign-reports/` |
| Panel sebagai MCP (alat untuk AI) | `POST /api/mcp`, `lib/mcp/` — tool memanggil `lib/actions` di dalam `actAs()`; token & akun di env `MCP_TOKEN_SHA256` / `MCP_USER_EMAIL` |
| Rencana berjalan (multi-fase) | `docs/plans/` — status tiap fase ada di dokumennya sendiri |
| Tes database, RLS, auth, storage | `tests/db/` (`pnpm test:db`) + [`docs/plans/test-before-leaving-supabase.md`](docs/plans/test-before-leaving-supabase.md) |
| Sisa string hardcode (i18n) | [`docs/i18n-backlog.md`](docs/i18n-backlog.md) — regen: `pnpm i18n:scan` |

## Konvensi penting

- Semua tabel app diawali prefix **`lp_`** (mis. `lp_landing_pages`, `lp_purchases`,
  `lp_sites`). Tabel lama pernah di-rename → lihat migration `2026062100xx_*`.
- Bahasa UI: **Indonesia** (`<html lang="id">`, locale `id_ID`).
- Tiga Supabase client di `lib/supabase/`:
  - `server.ts` — server components/actions, cookie-based, **terkena RLS**.
  - `client.ts` — browser.
  - `admin.ts` — Service Role Key, **bypass RLS**. Boleh di luar API route, tapi
    pemakaiannya wajib punya gate otorisasi sendiri.
  - Catatan: client cookie-based **tidak bisa** dipakai di dalam `unstable_cache`.
- **Semua input file di panel WAJIB `FileUploadCard`** (`components/file-upload-card.tsx`).
  Jangan `<input type="file">` telanjang: kartu itu yang memegang state kosong/terisi,
  nama + ukuran, tombol ganti/hapus, dan error. Dulu privat di `product-edit-form.tsx`,
  lalu layar lain menumbuhkan input sendiri yang bentuknya beda.
- **Manajer paketnya pnpm**, versinya dipatok di `packageManager`. `npm install`
  sengaja gagal (`scripts/only-pnpm.mjs`) — bukan soal selera: pin keamanan ada
  di `pnpm-workspace.yaml` yang tidak dibaca npm, dan node_modules npm yang
  di-hoist menyembunyikan dependency yang tidak pernah dideklarasikan.
  - Setelan pnpm (`overrides`, `allowBuilds`) ada di **`pnpm-workspace.yaml`**,
    bukan field `pnpm` di package.json — sejak pnpm 10 yang di package.json
    diabaikan diam-diam.
  - `allowBuilds` harus menjawab **setiap** install script dependency, termasuk
    yang ditolak; install gagal selama masih ada yang belum diputuskan.
- **Dua suite tes.** `pnpm test` murni — jalan tanpa Docker. `pnpm test:db` butuh
  stack Supabase lokal dan menguji database, RLS, grant, auth, dan storage yang
  sungguhan; menolak jalan kalau DB tertinggal dari file migration atau GoTrue
  lokal beda dari produksi. **Jalankan `pnpm test:db` setelah setiap migration** —
  suite murni tetap hijau waktu seluruh pendaftaran akun patah.
  - **Policy harus sama dengan gerbang aplikasinya.** Aksi yang menggerbang
    dengan `requireSiteAdmin`/`requireFeature` lalu menulis lewat client user
    butuh policy yang meloloskan orang yang sama — kalau tidak, layar itu gagal
    untuk orang yang dibuatkan layarnya. Kalau lebih longgar, satu panggilan
    PostgREST dari browser melewati gerbangnya.
  - **Grant kolom `lp_profiles` & `lp_landing_pages` adalah DAFTAR.** Kolom baru
    tidak otomatis bisa ditulis user; putuskan, grant, dan perbarui daftar di
    tesnya. (`avatar_url` gagal diam-diam sebulan karena ini.)
  - Tabel `lp_` baru: RLS menyala, lalu policy **atau** masuk daftar
    deny-all di `tests/db/rls-private.test.ts`. Snapshot permukaan keamanan
    (`tests/db/__snapshots__/rls-surface…`) hanya diperbarui dengan sadar (`-u`).
  - Tidak ada generated type — `tests/db/schema-contract.test.ts` yang memastikan
    setiap kolom yang disebut kode memang ada.
- Server Actions semua di `lib/actions/*.ts`.
- Kontak support hardcode di `lib/constants.ts` (`SUPPORT_CONTACT`).
- **Deploy: Vercel** — lihat "Branch, produksi, deploy" di atas. `NEXT_PUBLIC_*` disulih saat **build** — di Vercel
  dari env project-nya, di Worker dari `.env.production` lokal; ganti nilainya berarti deploy ulang.
- **Selesai mengubah kode → `scripts/ship.sh "pesan" <path>...`**: commit file
  yang disebut, push ke `main`, lalu deploy commit itu ke produksi —
  **tanpa diminta lagi tiap selesai** (push: permintaan Adam sejak 2026-09-22;
  deploy prod: sejak 2026-12-03). `SHIP_NO_DEPLOY=1` hanya kalau Adam meminta
  untuk tidak men-deploy.
- **Author commit selalu Adam, bukan Claude.** Identitasnya di config git
  **repo ini**, diisi Adam sekali per mesin (`git config user.name mudiadamz` +
  `git config user.email <emailnya>`); `ship.sh` menolak commit tanpa itu.
  Alamatnya sengaja **tidak ditulis di file mana pun**: hook privasi di sesi
  Claude memblokir setiap perintah shell yang menyebut file berisi alamat itu.
  **Tanpa trailer `Co-Authored-By: Claude…`** — ditegakkan di
  `~/.claude/settings.json` lewat `attribution.commit: ""` dan
  `attribution.pr: ""`.

## Auth & roles

- **Middleware** (`middleware.ts`): refresh sesi Supabase tiap request. `/panel/*` butuh login (redirect ke `/login`); user login yang buka `/login`/`/signup` diarahkan ke `?next=` kalau ada, kalau tidak ke `/panel`.
- **`?next=` sesudah login**: tujuan setelah masuk, dipakai checkout, reader, dan storefront chat (`/login?next=/`). Nilainya **wajib** lewat `safeNextPath()` (`lib/next-path.ts`) — `startsWith("/")` saja meloloskan `//evil.example`, yang browser resolve ke origin lain.
- **Sign-in**: email/password (`lib/actions/auth.ts: login`) atau Google OAuth (`signInWithGoogle` → `/auth/callback` `exchangeCodeForSession`).
- **OAuth di domain non-kanonik**: Supabase hanya kenal satu redirect URL, jadi login
  dari storefront lain kembali ke callback kanonik dengan `?sf=<host>`, lalu callback
  itu **meneruskan `code`-nya** ke `/auth/callback` domain asal — bukan menukarnya di
  situ, karena verifier PKCE-nya cookie milik domain asal. Aturan & penjagaannya di
  `lib/oauth-return.ts`; `?sf=` **wajib** divalidasi terhadap `lp_sites`. Konsekuensi:
  menambah domain tidak perlu menyentuh dashboard Supabase sama sekali.
- **Verifikasi email**: signup **tidak** menunggu verifikasi — project Supabase pakai
  `mailer_autoconfirm=true`, jadi `auth.users.email_confirmed_at` cuma berarti "boleh
  login". Bukti kepemilikan alamat ada di `lp_profiles.email_verified_at`, diisi lewat
  email Resend sendiri (`lib/email-verify.ts` → `/auth/verify-email`, token HMAC 24 jam).
  Signup Google langsung terverifikasi (lihat trigger `lp_handle_new_user`). Selama belum
  verified, `EmailConfirmBanner` selalu tampil di `/panel`; admin melihat statusnya +
  filter "Belum verifikasi" di `/panel/users`.
- **Tiga jenis akun: Company → Agent → Customer.** Satu akun global (email unik
  se-project Supabase). Detail & riwayat keputusannya di
  [`docs/plans/hierarchical-users.md`](docs/plans/hierarchical-users.md).
  - **`lp_profiles.account_type`** = `company | agent | customer`. Jenis akunnya.
    Tidak ada `role` lagi di tabel ini, dan **publisher bukan jenis akun**.
  - **`lp_site_agents(site_id, user_id)`** = Agent mana mengelola situs mana.
    Satu situs boleh punya beberapa Agent.
  - **`lp_site_members(site_id, user_id, is_publisher, publisher_*)`** = customer
    situs itu. Tabel ini **tidak menyimpan role**. `is_publisher` = customer ini
    boleh menjual **di situs ini**; berkas KYC-nya ada di baris yang sama, jadi
    verifikasinya per storefront.
  - Company lintas situs dan tidak perlu baris di mana pun: dia yang membuat
    situsnya, dan mengunci dirinya di luar domain baru adalah cara bodoh
    kehilangan akses.
  - Izin dijawab satu tempat: `lib/site-membership.ts` (`canManageSite`,
    `canSellOnSite`) di atas `SiteStanding` — tiga fakta dari tiga tabel, sengaja
    tidak diringkas jadi satu "role". Meringkasnya itu yang dulu membuat
    "publisher" tersimpan di dua tempat sekaligus.
- **Empat gate, jangan tertukar** (`lib/actions/profiles.ts`):
  - `requireAdmin()` — Company. Untuk aksi yang **tidak boleh
    didelegasikan**: buat/hapus situs, hapus akun, ban, ubah role platform.
  - `requireSiteAdmin(siteId?)` — Agent situs itu (Company selalu lolos).
    Dipakai layar & action per-situs. **Wajib menerima `siteId` yang dikirim
    klien**, bukan situs yang kebetulan sedang dilihat.
  - `canSellProducts()` — Company & Agent, tanpa menyebut situs.
    `canSellOnCurrentSite(siteId)` versi per-situsnya, dan **itu yang dipakai
    untuk publisher** — izin jualnya terikat satu situs, jadi gate yang tidak
    menyebut situs tidak bisa menjawabnya.
  - `requireFeature(key)` — Company dan Agent selalu lolos; selain
    itu fitur harus diberikan ke role-nya di peta situs itu. Nav panel digambar
    dari `getAccessibleFeatures()`.
- **Delegasi fitur admin**: daftar fitur yang bisa diberikan ada di `lib/features.ts`
  (`ADMIN_FEATURES`: stats, users, categories, contacts, inbox, hero, content, legal,
  hiring, custom-js). Peta role→fitur disimpan di `lp_site_settings` key
  `role_permissions` (`lib/role-permissions.ts`), diedit di `/panel/roles`, dibaca
  lewat `getRolePermissions(siteId)` yang ter-cache (tag `role-permissions`).
  **Per-situs**, dengan baris kanonik sebagai cadangan — situs yang belum pernah
  mengaturnya tidak kehilangan delegasi hanya karena barisnya belum dibuat.
- **Publisher (KYC)**: user melamar di `/panel/publisher` — nama legal, foto KTP +
  selfie, alamat, rekening bank, persetujuan syarat — lalu
  `lp_site_members.publisher_status` **situs itu** jadi `pending`. Ditulis dengan
  service-role karena user tidak boleh menaikkan statusnya sendiri. Admin
  menyetujui/menolak (`lib/actions/admin.ts`); `approved` menyalakan
  `lp_site_members.is_publisher` untuk situs itu — **bukan** mengubah jenis akun.
  Status ∈ `{none, pending, approved, rejected}`. Semua kolom `publisher_*` ada di
  `lp_site_members` sejak `20260903000000`; di `lp_profiles` sudah tidak ada.
- **Publisher hanya melihat miliknya sendiri**: pemisahan penjualan ada di
  `lib/actions/sales.ts` (satu read yang sudah di-scope per-role), **bukan** di
  halaman — supaya angka global tidak bisa diraih dengan merender komponen lain.
- Customer melihat pembelian, invoice, review.
- **Hapus user** (`DELETE /api/admin/users`, tombol di `/panel/users`): platform
  admin saja — beda dari **keluarkan dari situs** (`fromSite: true`) yang boleh
  dilakukan Agent dan hanya mencabut satu baris keanggotaan — ban itu kontrol yang bisa dibatalkan dan boleh didelegasikan, hapus tidak.
  Ditolak untuk: diri sendiri, akun Company (turunkan dulu), dan akun yang
  **masih punya produk** — `lp_landing_pages.user_id` cascade, jadi menghapus
  pemiliknya ikut menghapus katalog beserta filenya. Foto KTP/selfie di bucket
  `publisher-kyc` dihapus eksplisit (Storage tidak punya FK yang bisa cascade).
- **Menghapus user tidak menghapus uangnya.** `lp_purchases.user_id` dan
  `lp_plan_orders.user_id` sekarang **nullable + `ON DELETE SET NULL`**
  (migration `20260829000000`): baris penjualannya tetap ada tanpa nama, jadi omzet,
  jumlah penjualan, dan jejak invoice tidak berubah karena satu akun dihapus. Setiap
  pembaca `user_id` di dua tabel itu **wajib** tahan NULL — `lib/actions/sales.ts`
  dan `getStats`/`getCustomers` di `lib/actions/admin.ts` sudah.

> Flow buat & edit landing page (admin) ada di `app/panel/CLAUDE.md` — kebaca otomatis
> saat kerja di dalam `app/panel/`.

## Flow: render landing page publik (`/preview/[slug]`)

> **Rute ini pindah** dari `/lp/[slug]`. `next.config.ts` menyimpan redirect 308
> `/lp/:slug → /preview/:slug` — wajib, karena iklan yang jalan menunjuk ke URL lama.
> Preview juga **noindex** (lihat `docs/technical.md` → "Preview & SEO"), dan produk di sitemap
> menunjuk `/checkout/[slug]`.

- `getPageBySlug()` ambil `html_content`, `preview_type`, `preview_url` (di-`cache()`). `generateMetadata()` bangun OG/canonical.
- Berdasarkan `preview_type`: `pdf`/`link` → `<iframe src=…>` (PDF pakai `#toolbar=0`); selain itu HTML dirender di dalam `<iframe srcDoc={guardPreviewHtml(html)}>` sandbox `allow-scripts allow-same-origin allow-modals`.
- `lib/preview-guard.ts` inject CSS+JS anti-copy (blok klik kanan, copy/cut/drag/select, F12, Ctrl+S/U/P/A/C/X, devtools). Anchor `#section` di-handle agar scroll in-page.
- `preview-bar.tsx`: tombol "Kembali" + tombol Beli ("Ambil gratis" / "Checkout" / link eksternal).

## Flow: checkout & pembayaran (inti bisnis)

```
/checkout/[slug] (checkout-form.tsx)
  ├─ Gratis + login        → addPurchaseAction → insert lp_purchases (amount 0, method "free")
  ├─ Belum login           → tombol Google / email login
  ├─ Ada purchaseLink      → redirect ke URL eksternal
  └─ Berbayar + login      → POST /api/duitku/create-invoice
        └─ createDuitkuInvoice() (lib/duitku.ts)
             • signature MD5(merchantCode + amount + merchantOrderId + apiKey)
             • merchantOrderId = LP_{pageIdHex}_{userIdHex}
             • additionalParam = JSON {lp, u, e(email)}  ← dipakai callback decode
             • callbackUrl = SITE_URL/api/duitku/callback
             • returnUrl   = SITE_URL/checkout/{slug}/done
        → balas { paymentUrl } → frontend redirect ke gateway Duitku
                 ↓ user bayar
POST /api/duitku/callback   (server-to-server, balas 200 "OK" cepat)
  • verifikasi signature
  • resultCode !== "00" → stop (gagal)
  • resultCode === "00":
      - insert lp_purchases (invoice_number = INV-YYYYMMDD-XXXXX via lib/invoice.ts,
        payment_method dari paymentCode). Idempoten: UNIQUE(user_id, landing_page_id).
      - sendPurchaseConfirmationEmail() (Resend) berisi link download
      - sendMetaPurchaseEvent() (Meta CAPI, lib/meta-capi.ts) eventId = merchantOrderId
                 ↓ Duitku redirect
/checkout/[slug]/done
  • cek record purchase di DB (callback mungkin masih in-flight → tampilkan "diproses")
  • jika ada → tombol "Download ZIP" → /api/download/{slug}
  • PurchaseTracker fires event `purchase` (GA4 + Meta Pixel), dedup via merchantOrderId
GET /api/download/[slug]
  • cek login + ada record di lp_purchases (RLS)
  • generate signed URL Supabase Storage → redirect
```

### Tabel `lp_purchases`
`id, user_id (FK auth.users, **nullable** — NULL = akunnya sudah dihapus), landing_page_id (FK lp_landing_pages), purchased_at, amount, payment_method, invoice_number (UNIQUE), UNIQUE(user_id, landing_page_id)`.

## Tracking & analytics

- `lib/analytics.ts`: helper gtag/fbq. Event: `view_item`, `begin_checkout`, `purchase`.
- **Dedup Meta**: pixel browser & CAPI server pakai `eventId = merchantOrderId` yang sama → 1 konversi. `PurchaseTracker` cek localStorage agar tak double-fire saat refresh.
- Script marketing diinject via `components/marketing-scripts.tsx`; custom JS global dari `lp_site_settings` (key `custom_js`) via panel Custom JS.
- **Tracking & live chat per-situs** (`lp_site_settings` key `tracking`, `lib/tracking-config.ts`, diedit di `/panel/tracking`): GTM container id + property/widget Tawk.to, masing-masing punya fallback env (`NEXT_PUBLIC_GTM_ID`, `NEXT_PUBLIC_TAWK_*`). ID Tawk **dulu di-hardcode** — artinya tiap storefront niche membuka chat support milik bisnis lain. Dua ID-nya disimpan sebagai pasangan: satu kosong = chat mati, karena setengah pasangan menghasilkan URL embed yang 404 diam-diam.
- **Tombol WhatsApp melayang** (per-situs, `lp_site_settings` key `whatsapp`, diedit di `/panel/tracking`): nomornya **disegel** (AES-GCM, `lib/whatsapp-secret.ts`) karena `lp_site_settings` bisa dibaca publik, dan **tidak pernah dirender ke halaman**. Tombolnya `<button>` tanpa href; klik → `POST /api/wa` dengan token HMAC dari waktu render (terikat situs, ≥1 detik) + batas per-IP in-memory (`lib/whatsapp-rate.ts`) → balas URL wa.me. Pembaca setelan sengaja **di luar** modul `"use server"` (`lib/whatsapp-store.ts`) — export action = endpoint publik. Kunci: `WHATSAPP_CONTACT_SECRET`, cadangan service role key; ganti kunci = tombol mati sampai nomor disimpan ulang.
- `components/tawk-chat.tsx` menyembunyikan bubble di `/panel`, `/preview`, dan halaman depan template fullscreen — lewat `hideWidget()`, bukan dengan unmount: script Tawk menaruh iframe-nya sendiri di luar React, jadi unmount tidak menghapus apa pun.

## Flow sekunder

- **Hiring** (`/hiring`, `/hiring/test`): iklan lowongan + soal situasional, keduanya
  **data per-situs** di `lp_site_settings` key `hiring_content` (`lib/hiring-config.ts`),
  diedit di `/panel/hiring`. `enabled: false` → kedua route 404 dan link footer hilang.
  Upload CV PDF (≤5MB): `POST /api/hiring-test` upload ke bucket `hiring-cv` (admin
  client), **menilai jawaban dari DB** (indeks jawaban benar tidak pernah dikirim ke
  browser pelamar), lalu email hasil via Resend.
- **Halaman legal** (`/privacy`, `/terms`, `/refund`): satu renderer
  (`components/legal-page-view.tsx`) di atas `lp_site_settings` key `legal_content`
  (`lib/legal-config.ts`), diedit di `/panel/legal`. Body HTML, disanitasi saat simpan
  (`lib/page-html.ts`), dirender di `.page-prose`. URL-nya tetap — beda dari halaman
  editorial `lp_pages` yang slug-nya dibuat orang.
- **Inbound email** (`/api/webhooks/resend/inbound`): Resend kirim event `email.received` (verifikasi svix). Disimpan ke `lp_received_emails`, dibaca di panel Inbox. Butuh `RESEND_WEBHOOK_SECRET`.
- **MbahGPT** (template `mbahgpt`): storefront yang halaman depannya adalah chatbox
  ke model OpenRouter. Tabel `lp_chat_*`, inti di `lib/mbahgpt/`, streaming lewat
  `app/api/mbahgpt/chat`. Mati sendiri (halaman bilang "belum aktif") kalau
  `OPENROUTER_API_KEY` kosong. Detail & batasannya di [`docs/mbahgpt.md`](docs/mbahgpt.md).
- **Paket pengguna** (Free/Pro/Business/Enterprise + dua slot cadangan
  `tier5`/`tier6` yang dikirim tersembunyi): bawaan batasnya di
  `lib/plans.ts`, bisa ditimpa per-situs di `/panel/plans` (`lp_site_settings` key
  `plan_limits`) — baca lewat `resolvePlanLimits()`, jangan `PLANS[x].limits`.
  Nama tier, keterangannya, dan apakah ditampilkan ada di key `plan_meta` — baca
  lewat `resolvePlanMeta()`/`visiblePlanKeys()`, jangan `PLANS[x].label`.
  `plan_meta.enabled: false` mematikan seluruh penjualan tier di situs itu:
  `/upgrade` jadi 404 dan create-invoice menolak.
  Paket & masa aktif di `lp_profiles.plan` +
  `plan_expires_at`, harga per bulan per-situs di `lp_site_settings` key
  `plan_prices` (layar yang sama). Beli di `/upgrade` → `POST
  /api/plans/create-invoice` (order `PL_…` di `lp_plan_orders`) → callback Duitku
  yang sama dengan produk, dibedakan lewat prefix merchantOrderId. Ditegakkan di
  route chat (kuota harian, pencarian web, lampiran, riwayat) dan di
  `createLandingPage` (jumlah produk). Detail di [`docs/mbahgpt.md`](docs/mbahgpt.md).
- **Contacts** (`components/contact-form.tsx` → `lp_contacts`), dibaca admin di `/panel/contacts`.
- **Reviews** (`lp_reviews`), **categories** (`lp_landing_page_categories`, hierarki via `parent_id`), **site settings** (`lp_site_settings`).
- SEO: `app/sitemap.ts`, `app/robots.ts`, `app/opengraph-image.tsx`, `lib/seo.ts`, JSON-LD Organization di `app/layout.tsx`.

## Environment variables

Sumber tunggal: [`.env.example`](.env.example) — tiap variabel ada komentarnya di
sana. Daftarnya **tidak** diduplikasi di sini; salinan pasti menyimpang (pernah
terjadi: dokumen menyebut variabel yang sudah tidak dibaca kode, sementara variabel
wajib tidak tercatat sama sekali).

## Catatan migration

- Migration berurutan timestamp di `supabase/migrations/`. **Jangan menyalin daftar
  "yang terbaru" ke dokumen ini** — salinannya pasti basi (pernah tertinggal dua
  bulan); `ls supabase/migrations | tail` yang benar.
- Rangkaian `2026062100xx` adalah rename/merge tabel lama — perhatikan saat menyentuh nama tabel/kolom.
