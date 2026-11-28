# Runbook: produksi di server Linux — siapkan, pindah dari WSL, operasikan

Bagian dari [`docs/plans/linux-server-deploy.md`](../plans/linux-server-deploy.md).
Bagian A tidak menyentuh produksi sama sekali; produksi baru berpindah di bagian B.

```
git push main → GitHub Actions (unit + db → image ghcr.io/mudiadamz/landing-pages:<sha>)
              → ssh deploy@server  scripts/deploy.sh <sha>
server: docker-compose.yml = db + migrate (gerbang) + app + Caddy (80/443, TLS sendiri)
```

## Yang dibutuhkan

- **VPS Ubuntu 24.04 LTS** (atau Debian 12) dengan IPv4 publik. Server tidak
  mem-build apa pun, jadi kecil cukup: 2 vCPU, 2–4 GB RAM, disk 40 GB + ukuran
  file unggahan. amd64 bawaan; ARM juga bisa — isi variable `IMAGE_PLATFORMS`
  dengan `linux/arm64`.
- Akses DNS setiap domain di `lp_sites`, dan akses admin repo GitHub.

## A. Siapkan server (sekali, ±15 menit — produksi tidak tersentuh)

1. **Kunci deploy**, di laptop:
   ```bash
   ssh-keygen -t ed25519 -f lp-deploy -N "" -C ci-deploy
   ```
2. **Di server, sebagai root** — baca dulu yang akan dijalankan sebagai root:
   ```bash
   curl -fsSLO https://raw.githubusercontent.com/mudiadamz/landing-pages/main/scripts/server-setup.sh
   less server-setup.sh
   sudo DEPLOY_PUBKEY="<isi lp-deploy.pub>" bash server-setup.sh
   ```
   Hasilnya: Docker, user `deploy` (grup docker, tanpa sudo), clone di
   `/srv/landing_pages`, `/srv/backups`, ufw 22/80/443, backup harian 03:15.
3. **`/srv/landing_pages/.env.production`** (pemilik `deploy`, `chmod 600`):
   - salin variabel runtime dari `.env.local` di WSL — **kecuali `DATABASE_URL`**
     (compose yang mengisinya: role `app` ke container `db`);
   - tambahkan `POSTGRES_PASSWORD` dan `APP_DB_PASSWORD` (masing-masing
     `openssl rand -hex 32` — hex saja, keduanya masuk URL koneksi),
     `ACME_EMAIL`, dan `CUSTOM_DOMAIN_IP=<IP server ini>`.
4. **GitHub → Settings → Secrets and variables → Actions**
   - *Secrets*: `DEPLOY_HOST` = IP server · `DEPLOY_USER` = `deploy` ·
     `DEPLOY_SSH_KEY` = isi `lp-deploy` (yang privat) · `DEPLOY_KNOWN_HOSTS` =
     keluaran `ssh-keyscan -t ed25519 <IP>` — cocokkan sidik jarinya dengan
     `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` di konsol server.
   - *Variables*: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_GTM_ID`,
     `NEXT_PUBLIC_TAWK_PROPERTY_ID`, `NEXT_PUBLIC_TAWK_WIDGET_ID`,
     `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_FB_PIXEL_ID` — nilai yang sama
     dengan `.env.local` di WSL (disulih saat BUILD, makanya di sini dan bukan di
     server). **`DEPLOY_ENABLED` jangan diisi dulu.**
   - Opsional: *Environments → production → Required reviewers* = tombol
     "approve" sebelum setiap deploy.
5. Uji dari laptop: `ssh -i lp-deploy deploy@<IP> docker ps` → tabel kosong.
6. Sehari sebelum B: turunkan TTL record DNS yang akan dipindah jadi 60 detik.

## B. Pindah (jendela pemeliharaan, ±30 menit)

1. **WSL — hentikan app.** Sejak titik ini tidak ada tulisan baru.
   ```bash
   sudo systemctl stop landing-pages
   ```
2. **WSL — ambil data.** Nama database = segmen terakhir `DATABASE_URL` di
   `.env.development.local`; folder file = `STORAGE_ROOT` di `.env.local`, atau
   `.storage/` di checkout kalau tidak diisi.
   ```bash
   docker exec lp-dev-db-1 pg_dump -U postgres -d <db> -Fc > ~/lp-db.dump
   tar -C <folder-file> -czf ~/lp-storage.tgz .
   scp -i lp-deploy ~/lp-db.dump ~/lp-storage.tgz deploy@<IP>:/srv/backups/
   ```
3. **Server (sebagai `deploy`) — pulihkan.** `restore.sh` membuat dulu role dan
   keanggotaan role yang TIDAK ada di dump mana pun (tanpa itu semua jumlah baris
   cocok sementara setiap request gagal), lalu menolak kalau database sudah
   berisi.
   ```bash
   cd /srv/landing_pages && scripts/restore.sh /srv/backups/lp-db.dump /srv/backups/lp-storage.tgz
   ```
   Cocokkan angka yang dicetaknya dengan WSL:
   `docker exec lp-dev-db-1 psql -U postgres -d <db> -c "select count(*) from lp_purchases"` (dst.).
4. **GitHub** — variable `DEPLOY_ENABLED` = `true`, lalu *Actions → test → Run
   workflow* (branch main, `apply_migrations` TIDAK dicentang). Image dibangun,
   didorong, dan di-deploy. Gerbang migration lolos karena database hasil
   restore sudah di migration yang sama.
5. **DNS** (Cloudflare): untuk setiap host di
   `select host from lp_sites where active` yang sekarang CNAME ke
   `…cfargotunnel.com`, ganti jadi **A → IP server, "DNS only" (awan abu-abu)**:
   Caddy menerbitkan sertifikatnya sendiri, dan proxy Cloudflare memutus
   validasi Let's Encrypt. `edge.mbahgpt.com` juga **A → IP server** — domain
   pelanggan yang CNAME ke sana ikut sendiri; domain pelanggan apex (A ke IP edge
   lama) harus mengganti IP-nya, jadi kabari mereka (atau pakai IP edge lama
   sebagai server ini kalau memungkinkan).
6. **Uji asap**, sesudah DNS menyebar: halaman depan, login (email & Google),
   `/panel`, halaman produk, checkout sampai halaman Duitku (tanpa bayar),
   download oleh pembeli lama, unggah file di panel, satu storefront domain
   pelanggan. Log: `cd /srv/landing_pages && docker compose --env-file .env.production logs -f app`.
   Callback Duitku, redirect Google, dan webhook Resend memakai domain yang sama,
   jadi ikut DNS.
7. **Sehari kemudian, kalau tenang — pensiunkan WSL:**
   ```bash
   sudo systemctl disable --now landing-pages
   sudo rm /etc/systemd/system/landing-pages.service && sudo systemctl daemon-reload
   ```
   **Unit-nya wajib dihapus, bukan cuma dimatikan:** `ship.sh` men-deploy di mesin
   mana pun yang masih punya unit `landing-pages`. Lalu hapus ingress
   `mbahgpt.com`/`www` dari `/etc/cloudflared/config.yml` (term/ssh boleh
   tinggal). Sesudah ini lanjut ke fase 4 rencananya.

**Jalan mundur** (sebelum langkah 7): kembalikan record DNS ke tunnel, lalu
`sudo systemctl start landing-pages` di WSL. Tulisan di server baru sejak langkah
4 tidak ikut kembali — ambil dengan `scripts/backup.sh` di server kalau perlu.

## Sehari-hari

| Mau apa | Caranya |
|---|---|
| Deploy | push ke `main` (`scripts/ship.sh`). Lihat tab *Actions*. |
| Deploy ditolak "migrations are pending" | baca file migration-nya, lalu *Actions → test → Run workflow* dengan `apply_migrations` ✓ — atau di server `scripts/deploy.sh <sha> --apply-migrations` |
| Rollback | `ssh deploy@<IP> /srv/landing_pages/scripts/deploy.sh --rollback` (5 image terakhir disimpan) |
| Apa yang jalan | `scripts/deploy.sh --status` |
| Log | `docker compose --env-file .env.production logs -f app` |
| Ganti env runtime | edit `.env.production`, lalu `docker compose --env-file .env.production up -d --no-deps --force-recreate app` |
| Ganti `NEXT_PUBLIC_*` | ubah variable di GitHub, lalu *Run workflow* (harus build ulang) |
| Update Postgres/Caddy | `docker compose --env-file .env.production pull db caddy && docker compose --env-file .env.production up -d db caddy` (db restart sebentar) |
| Pulihkan dari backup | server baru → A → `scripts/restore.sh /srv/backups/db-….dump /srv/backups/storage-….tgz` → deploy |
| Backup ke luar server | pasang + konfigurasi rclone untuk user `deploy`, lalu `crontab -e` (sebagai `deploy`) dan awali baris backup dengan `RCLONE_REMOTE=b2:lp-backup` — tanpa itu backup ada di disk yang sama dengan database |
