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
| 1 | Repo: `migrate.mjs --gate` (+ tes db), compose pakai `APP_IMAGE` + gerbang + `start_interval`, Dockerfile (+`NEXT_PUBLIC_FB_PIXEL_ID` yang dulu hilang), `scripts/deploy.sh`, `scripts/restore.sh`, `scripts/server-setup.sh`, job CI `image` + `deploy` (mati selama `vars.DEPLOY_ENABLED` ≠ `true`) | ✅ diuji (di bawah) |
| 2 | Runbook [`docs/runbooks/linux-server.md`](../runbooks/linux-server.md): sewa server, setup, secrets, pindah data, DNS, sehari-hari | ✅ |
| 3 | Cutover dari WSL — runbook bagian A & B | 🟡 Adam |
| 4 | Bersih-bersih: `redeploy.sh` + skill `landing-redeploy` pensiun, `ship.sh` tanpa cabang deploy, CLAUDE.md "Deploy" ditulis ulang, database WSL berhenti jadi produksi (dev punya database sendiri) | ⏳ sesudah 3 |

## Bagaimana fase 1 diuji (2026-11-29)

- **Image asli**: job CI `image` membangunnya (amd64, ±2,5 menit, hijau). Di
  colima tidak bisa — VM-nya kehabisan memori di `next build` (exit 137).
- **Mekanik deploy, 32 pemeriksaan, semuanya lolos**, di stack compose sungguhan
  (db + migrate + app) dengan image pengganti yang membawa runner migration,
  migration, driver `pg`, user, dan folder storage yang sama, plus server kecil
  untuk `/api/health`. Origin = repo bare, server = clone, satu image per commit:
  DB kosong → ditolak, tidak ada yang naik · `--apply-migrations` → live, role
  `app` bisa `set role authenticated` · commit dengan migration baru → ditolak,
  versi lama tetap melayani, tabel tidak dibuat · image yang crash saat boot →
  versi sebelumnya dipulihkan · `--rollback` · `--status` · `backup.sh` → server
  kedua yang kosong → `restore.sh` → deploy lolos gerbang tanpa `--apply`, data,
  file (bisa dibaca user app), dan role app utuh.
- **`server-setup.sh`**, dua kali di Ubuntu 24.04 bersih (instalasi Docker
  di-stub — container tanpa systemd): user + grup docker, kunci sekali saja,
  izin 600, `/srv` tetap milik root, clone milik deploy, satu baris cron.
- **Belum**: instalasi Docker sungguhan di VM, Caddy menerbitkan sertifikat, dan
  job `deploy` lewat SSH — ketiganya baru terjadi di server sungguhan (fase 3).
