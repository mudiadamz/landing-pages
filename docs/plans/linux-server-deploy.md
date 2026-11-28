# Rencana: produksi pindah dari WSL2 ke server Linux biasa, deploy lewat CI

Dibuat 2026-11-28 (permintaan Adam: "deployment yang lebih standar", "dari WSL2
ke Linux yang lebih umum"). Status hanya ditulis di tabel ini.

## Bentuk sasaran

```
git push main → GitHub Actions: unit + db → image ghcr.io/mudiadamz/landing-pages:<sha>
             → deploy: ssh deploy@server  scripts/deploy.sh <sha>
server (Ubuntu/Debian, Docker): docker-compose.yml = db + migrate(gerbang) + app + Caddy
```

- Server tidak pernah mem-build; yang jalan = image dari commit yang diuji, bukan
  working tree tempat sesi AI mengedit.
- **Migration tetap DITOLAK otomatis** (keputusan Adam): `migrate --gate` keluar 1
  kalau ada yang belum diterapkan, app lama tetap melayani. Menerapkan = langkah
  sengaja: `scripts/deploy.sh <sha> --apply-migrations`, atau workflow "test"
  dijalankan manual dengan `apply_migrations`.
- Caddy (on-demand TLS lewat `/api/tls-check`) di server itu sendiri, jadi domain
  pelanggan cukup diarahkan ke IP server — tanpa Cloudflare Tunnel, tanpa edge VPS.

## Status

| # | Isi | Status |
|---|---|---|
| 0 | Keputusan di atas | ✅ |
| 1 | Repo: `migrate.mjs --gate` (+ tes db, hijau), compose pakai `APP_IMAGE` + gerbang, Dockerfile (+`NEXT_PUBLIC_FB_PIXEL_ID` yang dulu hilang), `scripts/deploy.sh`, `scripts/restore.sh`, `scripts/server-setup.sh`, job CI `image` + `deploy` (mati selama `vars.DEPLOY_ENABLED` ≠ `true`) | 🟡 ditulis & di-commit; **belum diuji end-to-end** — lihat "Lanjutkan di sini" |
| 2 | Runbook `docs/runbooks/linux-server.md` (sewa server, setup, secrets, pindah data, DNS) | ⏳ belum ditulis |
| 3 | Cutover dari WSL (Adam) | ⏳ |
| 4 | Bersih-bersih: `redeploy.sh` + skill `landing-redeploy` pensiun, `ship.sh` tanpa cabang deploy, CLAUDE.md "Deploy" ditulis ulang, database WSL berhenti jadi produksi | ⏳ sesudah 3 |

## Lanjutkan di sini (fase 1)

1. Uji stack di colima: build `lp-local:<sha>`, clone repo ke scratch sebagai
   "server", `.env.production` minimal, `DEPLOY_NO_PULL=1 IMAGE_REPO=lp-local
   DEPLOY_SERVICES=app`. Skenario: DB kosong → ditolak; `--apply-migrations` →
   live; commit dengan migration baru → ditolak, versi lama tetap jalan; image
   rusak → kembali ke versi sebelumnya; `--rollback`; `--status`.
2. Uji `restore.sh`: `backup.sh` dari stack uji → stack baru → login sebagai
   `app` lalu `set role authenticated` harus berhasil (membership role tidak ada
   di pg_dump — itu alasan skrip ini ada).
3. Hal yang perlu dipastikan: `docker compose up --no-deps --wait` dengan service
   `migrate` sekali-jalan; `server-setup.sh` di VM Ubuntu bersih.
