# Jurnal Kepengawasan — Versi Deploy

Versi mandiri (bukan artifact Claude.ai) dari aplikasi Jurnal Kepengawasan, siap
di-deploy ke Netlify sebagai situs sendiri dengan alamat sendiri.

## Struktur berkas

```
jurnal-kepengawasan-deploy/
├── dist/
│   └── index.html            ← aplikasi (React + semua library sudah tergabung dalam 1 berkas)
├── netlify/
│   └── functions/
│       └── claude-proxy.js   ← fungsi server yang meneruskan permintaan "Saran AI" ke Anthropic API
├── netlify.toml               ← konfigurasi Netlify
└── README.md
```

## Yang berubah dari versi Claude.ai

| Bagian | Versi Claude.ai (artifact) | Versi deploy ini |
| --- | --- | --- |
| Penyimpanan data (kegiatan & foto) | `window.storage` bawaan Claude.ai | **IndexedDB** di peramban perangkat ini (lokal, per perangkat) |
| Panggilan AI untuk saran laporan | Langsung ke Anthropic, key ditangani otomatis | Lewat fungsi server `claude-proxy.js`, memakai API key Anda sendiri |
| Tailwind CSS | Disediakan otomatis oleh Claude.ai | Dimuat dari Tailwind CDN (`cdn.tailwindcss.com`) |

⚠️ **Penting soal data:** karena data disimpan di IndexedDB peramban, data **tidak
otomatis tersinkron** antara HP dan laptop, dan **akan hilang jika cache/data
situs di peramban dibersihkan**. Gunakan tombol *"Unduh Ringkasan Bulanan
(.doc)"* secara rutin sebagai cadangan, atau hubungi saya bila suatu saat ingin
memindahkan penyimpanan ke basis data cloud (mis. Supabase) supaya bisa diakses
dari banyak perangkat.

## Langkah Deploy ke Netlify

**Prasyarat:**
- Akun Netlify (gratis) — https://app.netlify.com
- Node.js terpasang di komputer, lalu pasang Netlify CLI:
  ```
  npm install -g netlify-cli
  ```
- API key dari Anthropic Console — https://console.anthropic.com/settings/keys

**Langkah:**

1. Buka folder ini lewat terminal:
   ```
   cd jurnal-kepengawasan-deploy
   ```

2. Login ke Netlify:
   ```
   netlify login
   ```

3. Hubungkan folder ini ke situs Netlify baru:
   ```
   netlify init
   ```
   Pilih **"Create & configure a new site"**, ikuti instruksinya (nama situs
   bebas, bisa diubah nanti).

4. Atur API key sebagai environment variable (jangan pernah menaruh key
   langsung di dalam kode):
   ```
   netlify env:set ANTHROPIC_API_KEY sk-ant-xxxxxxxxxxxxxxxx
   ```

5. Deploy ke produksi:
   ```
   netlify deploy --prod
   ```

6. Netlify akan menampilkan alamat situs (mis. `https://jurnal-kepengawasan-xxxx.netlify.app`).
   Buka alamat itu di HP/Android — bisa juga ditambahkan ke layar utama (Add
   to Home Screen) agar terasa seperti aplikasi.

> Catatan: deploy lewat drag-and-drop di situs Netlify (tanpa CLI) **tidak**
> menyertakan fungsi server, sehingga fitur "Minta Saran AI" tidak akan
> berfungsi. Gunakan Netlify CLI (langkah di atas) atau hubungkan repositori
> GitHub agar folder `netlify/functions` ikut ter-deploy.

## Menguji secara lokal sebelum deploy

```
netlify dev
```
Perintah ini menjalankan situs beserta fungsi server di komputer Anda
(biasanya di `http://localhost:8888`), sehingga fitur "Minta Saran AI" juga
bisa diuji tanpa perlu deploy dulu. Pastikan `ANTHROPIC_API_KEY` sudah diatur
(langkah 4) sebelum menjalankan `netlify dev`.

## Alternatif platform lain

Struktur ini memakai konvensi Netlify Functions. Untuk Vercel atau Cloudflare
Pages, `dist/index.html` bisa langsung dipakai apa adanya, tetapi
`claude-proxy.js` perlu disesuaikan formatnya (Vercel: `api/claude-proxy.js`
dengan `export default async function handler(req, res) {...}`; Cloudflare
Pages: `functions/claude-proxy.js` dengan `export async function onRequestPost({ request, env }) {...}`).
Beri tahu saya bila Anda ingin memakai salah satunya — bisa saya siapkan
versinya sekaligus.

## Berkas sumber (untuk pengeditan lebih lanjut)

Folder `src/` berisi kode sumber React asli (`app.jsx`) sebelum digabung
menjadi satu berkas `dist/index.html`. Anda tidak perlu menyentuhnya untuk
deploy — cukup pakai `dist/index.html` apa adanya. Simpan folder ini untuk
sesi berikutnya bila ingin meminta perubahan fitur lagi; saya akan menggabung
ulang (build) menjadi `dist/index.html` yang baru.

