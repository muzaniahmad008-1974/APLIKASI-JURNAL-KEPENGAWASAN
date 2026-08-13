import { useState, useEffect, useRef, useMemo } from "react";
import {
  CalendarDays,
  NotebookPen,
  History as HistoryIcon,
  BarChart3,
  Camera,
  X,
  Trash2,
  Pencil,
  Sparkles,
  Loader2,
  Check,
  School,
  User,
  Clock,
  MapPin,
  Plus,
  Download,
  ImageOff,
  Images,
  ChevronDown,
  ChevronUp,
  Search,
} from "lucide-react";

const JENIS_KEGIATAN = [
  "Supervisi Akademik",
  "Supervisi Manajerial",
  "Pembinaan Guru PAI",
  "Monitoring & Evaluasi",
  "Pembinaan Kepala Sekolah",
  "Diklat/Bimbingan Teknis",
  "Rapat/Koordinasi",
  "Penilaian Kinerja",
  "Kegiatan Lainnya",
];

const BADGE_CLASSES = ["badge-teal", "badge-ochre", "badge-brick", "badge-navy"];
function jenisBadgeClass(jenis) {
  const idx = JENIS_KEGIATAN.indexOf(jenis);
  return BADGE_CLASSES[(idx >= 0 ? idx : 0) % BADGE_CLASSES.length];
}

const HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function uid() {
  return "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function todayStr() {
  const d = new Date();
  const off = d.getTimezoneOffset();
  const local = new Date(d.getTime() - off * 60000);
  return local.toISOString().slice(0, 10);
}

function thisMonthKey() {
  return todayStr().slice(0, 7);
}

function formatDateLong(dateStr) {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr + "T00:00:00");
    return new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);
  } catch (e) {
    return dateStr;
  }
}

function formatDateShort(dateStr) {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr + "T00:00:00");
    return new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short" }).format(d);
  } catch (e) {
    return dateStr;
  }
}

function formatMonthLabel(monthKey) {
  if (!monthKey) return "";
  try {
    const d = new Date(monthKey + "-01T00:00:00");
    return new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(d);
  } catch (e) {
    return monthKey;
  }
}

function compressImage(file, maxWidth = 1000, quality = 0.62) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => reject(new Error("Gagal membaca gambar"));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error("Gagal membaca berkas"));
    reader.readAsDataURL(file);
  });
}

const emptyForm = {
  tanggal: todayStr(),
  jenisKegiatan: "",
  sekolah: "",
  guruPai: "",
  waktuMulai: "",
  waktuSelesai: "",
  uraian: "",
  catatanAI: "",
};

export default function App() {
  const [entries, setEntries] = useState([]);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState("agenda");
  const [toastMsg, setToastMsg] = useState("");
  const [showStamp, setShowStamp] = useState(false);

  const [form, setForm] = useState(emptyForm);
  const [formPhotos, setFormPhotos] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");

  const [photoCache, setPhotoCache] = useState({});
  const [expandedId, setExpandedId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const [filterMonth, setFilterMonth] = useState("");
  const [filterJenis, setFilterJenis] = useState("Semua");
  const [filterSearch, setFilterSearch] = useState("");

  const [ringkasanMonth, setRingkasanMonth] = useState(thisMonthKey());
  const [exportingDoc, setExportingDoc] = useState(false);

  const [draftReady, setDraftReady] = useState(false);
  const [draftNotice, setDraftNotice] = useState(false);
  const draftTimerRef = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await window.storage.get("entries", false);
        if (res && res.value) {
          setEntries(JSON.parse(res.value));
        }
      } catch (e) {
        // belum ada data tersimpan
      }
      setDataLoaded(true);
    })();
  }, []);

  // Pulihkan draf kegiatan yang belum tersimpan (mis. saat berpindah ke aplikasi kamera
  // di Android sempat membuat tab ini dimuat ulang oleh sistem dan state React hilang).
  useEffect(() => {
    if (!dataLoaded) return;
    (async () => {
      try {
        const res = await window.storage.get("draft-entry", false);
        if (res && res.value) {
          const parsed = JSON.parse(res.value);
          if (parsed && parsed.form) {
            setForm(parsed.form);
            setFormPhotos(parsed.formPhotos || []);
            setDraftNotice(true);
          }
        }
      } catch (e) {
        // tidak ada draf tersimpan
      } finally {
        setDraftReady(true);
      }
    })();
  }, [dataLoaded]);

  // Simpan draf secara otomatis (debounced) selama mengisi form kegiatan baru,
  // supaya foto & isian tidak hilang bila aplikasi sempat dimuat ulang.
  useEffect(() => {
    if (!draftReady || editingId) return;
    const hasContent =
      form.jenisKegiatan || form.sekolah.trim() || form.uraian.trim() || form.catatanAI.trim() || formPhotos.length > 0;
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    draftTimerRef.current = setTimeout(async () => {
      try {
        if (hasContent) {
          await window.storage.set("draft-entry", JSON.stringify({ form, formPhotos }), false);
        } else {
          await window.storage.delete("draft-entry", false);
        }
      } catch (e) {
        // penyimpanan draf gagal, tidak kritis, isian tetap ada di layar
      }
    }, 700);
    return () => clearTimeout(draftTimerRef.current);
  }, [form, formPhotos, editingId, draftReady]);

  async function discardDraft() {
    resetForm();
    setDraftNotice(false);
    try {
      await window.storage.delete("draft-entry", false);
    } catch (e) {
      // sudah tidak ada
    }
  }

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(""), 2600);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const daftarSekolah = useMemo(() => {
    return Array.from(new Set(entries.map((e) => e.sekolah).filter(Boolean)));
  }, [entries]);

  const daftarGuru = useMemo(() => {
    return Array.from(new Set(entries.map((e) => e.guruPai).filter(Boolean)));
  }, [entries]);

  async function persistEntries(next) {
    setEntries(next);
    try {
      await window.storage.set("entries", JSON.stringify(next), false);
    } catch (e) {
      setToastMsg("Gagal menyimpan data. Periksa koneksi lalu coba lagi.");
    }
  }

  async function ensurePhotosLoaded(ids) {
    const missing = ids.filter((id) => !photoCache[id]);
    if (missing.length === 0) return;
    const loaded = {};
    for (const id of missing) {
      try {
        const res = await window.storage.get(`photo:${id}`, false);
        if (res && res.value) loaded[id] = res.value;
      } catch (e) {
        // foto tidak ditemukan
      }
    }
    setPhotoCache((prev) => ({ ...prev, ...loaded }));
  }

  function resetForm() {
    setForm(emptyForm);
    setFormPhotos([]);
    setEditingId(null);
    setAiError("");
  }

  function startNewEntryToday() {
    resetForm();
    setForm((f) => ({ ...f, tanggal: todayStr() }));
    setActiveTab("catat");
  }

  async function startEdit(entry) {
    if (entry.photoIds && entry.photoIds.length) {
      await ensurePhotosLoaded(entry.photoIds);
    }
    setForm({
      tanggal: entry.tanggal,
      jenisKegiatan: entry.jenisKegiatan,
      sekolah: entry.sekolah,
      guruPai: entry.guruPai || "",
      waktuMulai: entry.waktuMulai || "",
      waktuSelesai: entry.waktuSelesai || "",
      uraian: entry.uraian || "",
      catatanAI: entry.catatanAI || "",
    });
    setFormPhotos(
      (entry.photoIds || []).map((id) => ({ id, dataUrl: photoCache[id] || null, isNew: false }))
    );
    setEditingId(entry.id);
    setAiError("");
    setDraftNotice(false);
    setActiveTab("catat");
  }

  async function handlePhotoSelect(e) {
    const input = e.target;
    const files = Array.from(input.files || []);
    if (files.length === 0) return;
    setPhotoBusy(true);
    try {
      for (const file of files) {
        try {
          const dataUrl = await compressImage(file);
          setFormPhotos((prev) => [...prev, { id: uid(), dataUrl, isNew: true }]);
        } catch (err) {
          setToastMsg("Gagal memproses salah satu foto, foto lain tetap diproses.");
        }
      }
    } finally {
      setPhotoBusy(false);
      // reset lewat referensi input yang memicu, aman untuk input kamera maupun galeri
      input.value = "";
    }
  }

  function removeFormPhoto(id) {
    setFormPhotos((prev) => prev.filter((p) => p.id !== id));
  }

  function triggerStamp() {
    setShowStamp(true);
    setTimeout(() => setShowStamp(false), 1150);
  }

  async function saveEntry() {
    if (!form.tanggal || !form.jenisKegiatan || !form.sekolah.trim()) {
      setToastMsg("Lengkapi tanggal, jenis kegiatan, dan sekolah/lokasi.");
      return;
    }
    setSaving(true);
    try {
      const finalPhotoIds = [];
      for (const p of formPhotos) {
        if (p.isNew) {
          await window.storage.set(`photo:${p.id}`, p.dataUrl, false);
          setPhotoCache((prev) => ({ ...prev, [p.id]: p.dataUrl }));
        }
        finalPhotoIds.push(p.id);
      }
      let createdAt = new Date().toISOString();
      if (editingId) {
        const original = entries.find((e) => e.id === editingId);
        if (original) {
          createdAt = original.createdAt;
          const removed = (original.photoIds || []).filter((id) => !finalPhotoIds.includes(id));
          for (const id of removed) {
            try {
              await window.storage.delete(`photo:${id}`, false);
            } catch (e) {
              // sudah tidak ada
            }
          }
        }
      }
      const entryObj = {
        id: editingId || uid(),
        tanggal: form.tanggal,
        jenisKegiatan: form.jenisKegiatan,
        sekolah: form.sekolah.trim(),
        guruPai: form.guruPai.trim(),
        waktuMulai: form.waktuMulai,
        waktuSelesai: form.waktuSelesai,
        uraian: form.uraian.trim(),
        catatanAI: form.catatanAI.trim(),
        photoIds: finalPhotoIds,
        createdAt,
      };
      const next = editingId
        ? entries.map((e) => (e.id === editingId ? entryObj : e))
        : [...entries, entryObj];
      await persistEntries(next);
      try {
        await window.storage.delete("draft-entry", false);
      } catch (e) {
        // sudah tidak ada
      }
      setDraftNotice(false);
      triggerStamp();
      setToastMsg(editingId ? "Perubahan tersimpan." : "Kegiatan tercatat.");
      resetForm();
      setActiveTab("riwayat");
      setExpandedId(entryObj.id);
    } finally {
      setSaving(false);
    }
  }

  async function deleteEntry(id) {
    const entry = entries.find((e) => e.id === id);
    if (entry) {
      for (const pid of entry.photoIds || []) {
        try {
          await window.storage.delete(`photo:${pid}`, false);
        } catch (e) {
          // sudah tidak ada
        }
      }
    }
    const next = entries.filter((e) => e.id !== id);
    await persistEntries(next);
    setConfirmDeleteId(null);
    setToastMsg("Kegiatan dihapus.");
  }

  async function requestAISuggestion() {
    if (!form.jenisKegiatan || !form.sekolah.trim()) {
      setAiError("Isi jenis kegiatan dan sekolah/lokasi terlebih dahulu.");
      return;
    }
    setAiLoading(true);
    setAiError("");
    try {
      const prompt = `Anda membantu seorang Pengawas Sekolah (Pengawas Sekolah Ahli Madya) sekaligus Pengawas PAI menuliskan catatan hasil kegiatan untuk jurnal kepengawasan harian resmi, dalam Bahasa Indonesia baku.

Data kegiatan:
- Tanggal: ${formatDateLong(form.tanggal)}
- Jenis kegiatan: ${form.jenisKegiatan}
- Sekolah/lokasi: ${form.sekolah}
${form.guruPai ? `- Guru PAI terkait: ${form.guruPai}\n` : ""}${form.waktuMulai ? `- Waktu: ${form.waktuMulai}${form.waktuSelesai ? " - " + form.waktuSelesai : ""}\n` : ""}- Catatan singkat dari pengawas: "${form.uraian || "(belum ada catatan rinci, susun draf umum yang wajar untuk jenis kegiatan ini)"}"

Tulis SATU paragraf catatan hasil kegiatan (sekitar 120-180 kata) dengan alur: tujuan kegiatan, proses/pelaksanaan singkat, hasil/temuan, dan tindak lanjut bila relevan. Gunakan bahasa laporan dinas yang lugas, profesional, dan mudah dibaca. JANGAN mengarang nama orang, angka, atau data spesifik yang tidak disebutkan pada catatan singkat di atas; jika detail belum tersedia, gunakan kalimat umum yang wajar untuk jenis kegiatan tersebut. Balas HANYA dengan paragraf catatan itu sendiri, tanpa judul dan tanpa kalimat pembuka/penutup tambahan.`;

      const response = await fetch("/.netlify/functions/claude-proxy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-5",
          max_tokens: 1000,
          messages: [{ role: "user", content: prompt }],
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data && data.error ? data.error : "Permintaan ke server gagal");
      }
      const text = (data.content || [])
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      if (!text) throw new Error("Respons kosong");
      setForm((f) => ({ ...f, catatanAI: text }));
    } catch (err) {
      setAiError(err && err.message ? `Gagal mendapatkan saran AI: ${err.message}` : "Gagal mendapatkan saran AI. Silakan coba lagi.");
    } finally {
      setAiLoading(false);
    }
  }

  const sortedEntries = useMemo(() => {
    return [...entries].sort((a, b) => {
      if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
      return (b.createdAt || "").localeCompare(a.createdAt || "");
    });
  }, [entries]);

  const filteredEntries = useMemo(() => {
    return sortedEntries.filter((e) => {
      if (filterMonth && !e.tanggal.startsWith(filterMonth)) return false;
      if (filterJenis !== "Semua" && e.jenisKegiatan !== filterJenis) return false;
      if (filterSearch.trim()) {
        const q = filterSearch.trim().toLowerCase();
        const hay = `${e.sekolah} ${e.guruPai} ${e.uraian} ${e.catatanAI} ${e.jenisKegiatan}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sortedEntries, filterMonth, filterJenis, filterSearch]);

  const bulanIniCount = entries.filter((e) => e.tanggal.startsWith(thisMonthKey())).length;
  const recentEntries = sortedEntries.slice(0, 5);

  const last7 = useMemo(() => {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const off = d.getTimezoneOffset();
      const local = new Date(d.getTime() - off * 60000);
      const key = local.toISOString().slice(0, 10);
      const has = entries.some((e) => e.tanggal === key);
      days.push({ key, has, dow: d.getDay(), isToday: i === 0 });
    }
    return days;
  }, [entries]);

  const ringkasanEntries = useMemo(
    () => entries.filter((e) => e.tanggal.startsWith(ringkasanMonth)),
    [entries, ringkasanMonth]
  );
  const jenisStats = useMemo(() => {
    const counts = {};
    ringkasanEntries.forEach((e) => {
      counts[e.jenisKegiatan] = (counts[e.jenisKegiatan] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [ringkasanEntries]);
  const maxJenisCount = jenisStats.length ? jenisStats[0][1] : 0;
  const sekolahDikunjungi = useMemo(
    () => new Set(ringkasanEntries.map((e) => e.sekolah)).size,
    [ringkasanEntries]
  );
  const totalFotoBulan = ringkasanEntries.reduce((sum, e) => sum + (e.photoIds ? e.photoIds.length : 0), 0);

  async function exportRingkasanDoc() {
    if (ringkasanEntries.length === 0) {
      setToastMsg("Belum ada kegiatan pada bulan ini untuk diekspor.");
      return;
    }
    setExportingDoc(true);
    try {
      // Pastikan semua foto bulan terpilih sudah dimuat dari penyimpanan (photoCache
      // hanya berisi foto yang sempat dibuka lewat tab Riwayat), lalu gabungkan.
      const neededIds = Array.from(new Set(ringkasanEntries.flatMap((e) => e.photoIds || [])));
      const missingIds = neededIds.filter((id) => !photoCache[id]);
      const loaded = {};
      for (const id of missingIds) {
        try {
          const res = await window.storage.get(`photo:${id}`, false);
          if (res && res.value) loaded[id] = res.value;
        } catch (e) {
          // foto tidak ditemukan, lewati
        }
      }
      if (Object.keys(loaded).length > 0) {
        setPhotoCache((prev) => ({ ...prev, ...loaded }));
      }
      const photoMap = { ...photoCache, ...loaded };

      const sorted = [...ringkasanEntries].sort((a, b) => a.tanggal.localeCompare(b.tanggal));

      const rows = sorted
        .map(
          (e) => `<tr>
          <td>${formatDateShort(e.tanggal)}</td>
          <td>${e.jenisKegiatan}</td>
          <td>${e.sekolah}${e.guruPai ? " (" + e.guruPai + ")" : ""}</td>
          <td>${(e.catatanAI || e.uraian || "-").replace(/\n/g, "<br/>")}</td>
          <td style="text-align:center">${e.photoIds ? e.photoIds.length : 0}</td>
        </tr>`
        )
        .join("");

      const dokumentasiBlocks = sorted
        .filter((e) => (e.photoIds || []).some((id) => photoMap[id]))
        .map((e) => {
          const imgs = (e.photoIds || [])
            .filter((id) => photoMap[id])
            .map(
              (id) =>
                `<img src="${photoMap[id]}" style="width:170px;height:170px;object-fit:cover;border:1px solid #CBBFA0;border-radius:4px;margin:0 6px 6px 0;" />`
            )
            .join("");
          return `<div style="margin-bottom:18px;">
            <p style="font-size:12px;margin:0 0 6px 0;"><b>${formatDateLong(e.tanggal)}</b> — ${e.jenisKegiatan} — ${e.sekolah}</p>
            <div>${imgs}</div>
          </div>`;
        })
        .join("");

      const html = `<html><head><meta charset="utf-8"><title>Ringkasan Jurnal Kepengawasan</title></head>
      <body style="font-family:Calibri,Arial,sans-serif;">
      <h2>Ringkasan Jurnal Kepengawasan</h2>
      <p>Periode: ${formatMonthLabel(ringkasanMonth)}</p>
      <table border="1" cellpadding="6" style="border-collapse:collapse;width:100%;font-size:12px;">
        <tr style="background:#1B2A4A;color:#fff;">
          <th>Tanggal</th><th>Jenis Kegiatan</th><th>Sekolah / Guru PAI</th><th>Catatan</th><th>Foto</th>
        </tr>
        ${rows}
      </table>
      ${
        dokumentasiBlocks
          ? `<h3 style="margin-top:26px;">Dokumentasi Kegiatan</h3>${dokumentasiBlocks}`
          : ""
      }
      <p style="margin-top:16px;font-size:11px;color:#555;">Diekspor dari Jurnal Kepengawasan pada ${formatDateLong(todayStr())}.</p>
      </body></html>`;
      const blob = new Blob(["\ufeff", html], { type: "application/msword" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Ringkasan-Jurnal-${ringkasanMonth}.doc`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      setToastMsg("Gagal membuat berkas ringkasan. Coba lagi.");
    } finally {
      setExportingDoc(false);
    }
  }

  return (
    <div className="app-shell font-body" style={{ minHeight: "100%" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap');
        :root {
          --ink-navy: #1B2A4A;
          --ink-navy-light: #2A3E66;
          --paper: #F1ECDD;
          --paper-soft: #F8F4E9;
          --ledger-line: #CBBFA0;
          --ochre: #C98A2C;
          --ochre-dark: #9C6A1D;
          --teal: #2F6E64;
          --teal-dark: #1F3F3A;
          --charcoal: #2A2622;
          --brick: #A8503F;
          --muted: #8A8271;
        }
        .font-display { font-family: 'Fraunces', serif; }
        .font-body { font-family: 'Inter', sans-serif; }
        .font-mono { font-family: 'JetBrains Mono', monospace; }
        .app-shell { background: var(--paper); color: var(--charcoal); }
        .bg-navy { background: var(--ink-navy); }
        .bg-paper-soft { background: var(--paper-soft); }
        .bg-ochre { background: var(--ochre); }
        .bg-teal { background: var(--teal); }
        .text-navy { color: var(--ink-navy); }
        .text-ochre { color: var(--ochre-dark); }
        .text-teal { color: var(--teal-dark); }
        .text-brick { color: var(--brick); }
        .text-muted { color: var(--muted); }
        .border-ledger { border-color: var(--ledger-line); }
        .ledger-card {
          background: var(--paper-soft);
          border: 1px solid var(--ledger-line);
          border-radius: 12px;
          position: relative;
          overflow: hidden;
        }
        .ledger-card::before {
          content: '';
          position: absolute; left: 9px; top: 12px; bottom: 12px; width: 5px;
          background-image: radial-gradient(circle, var(--paper) 2.4px, transparent 2.5px);
          background-size: 5px 16px;
          background-repeat: repeat-y;
          opacity: .75;
        }
        .ledger-card-body { padding-left: 24px; }
        .badge {
          display: inline-flex; align-items: center; font-size: 11px; font-weight: 600;
          padding: 3px 9px; border-radius: 999px; border: 1px solid transparent; white-space: nowrap;
        }
        .badge-teal { background: rgba(47,110,100,.13); color: var(--teal-dark); border-color: rgba(47,110,100,.35); }
        .badge-ochre { background: rgba(201,138,44,.15); color: var(--ochre-dark); border-color: rgba(201,138,44,.4); }
        .badge-brick { background: rgba(168,80,63,.13); color: var(--brick); border-color: rgba(168,80,63,.35); }
        .badge-navy { background: rgba(27,42,74,.10); color: var(--ink-navy); border-color: rgba(27,42,74,.3); }
        .nav-btn { color: rgba(241,236,221,.55); }
        .nav-btn.active { color: var(--ochre); }
        .btn-primary {
          background: var(--ochre); color: #fff; font-weight: 600; border-radius: 10px;
          transition: transform .15s ease, background .15s ease;
        }
        .btn-primary:hover:not(:disabled) { background: var(--ochre-dark); }
        .btn-primary:active:not(:disabled) { transform: scale(.98); }
        .btn-primary:disabled { opacity: .5; }
        .btn-ghost {
          background: transparent; border: 1px solid var(--ledger-line); color: var(--charcoal); border-radius: 10px;
        }
        .btn-ghost:hover { background: rgba(0,0,0,.03); }
        .field-input {
          width: 100%; border: 1px solid var(--ledger-line); border-radius: 8px; padding: 9px 11px;
          background: #fff; font-family: 'Inter', sans-serif; font-size: 14px; color: var(--charcoal);
        }
        .field-input:focus { outline: 2px solid var(--teal); outline-offset: 1px; }
        .field-label { font-size: 12px; font-weight: 600; color: var(--ink-navy); margin-bottom: 4px; display: block; }
        .stamp-overlay {
          position: fixed; inset: 0; display: flex; align-items: center; justify-content: center;
          background: rgba(27,42,74,.35); z-index: 50; pointer-events: none;
        }
        .stamp {
          width: 132px; height: 132px; border-radius: 50%; border: 4px solid var(--brick); color: var(--brick);
          display: flex; align-items: center; justify-content: center; flex-direction: column;
          background: rgba(248,244,233,.94); animation: stampIn .9s cubic-bezier(.2,1.7,.4,1) forwards;
          font-family: 'JetBrains Mono', monospace;
        }
        @keyframes stampIn {
          0% { transform: scale(0) rotate(-24deg); opacity: 0; }
          55% { transform: scale(1.18) rotate(-8deg); opacity: 1; }
          100% { transform: scale(1) rotate(-8deg); opacity: 1; }
        }
        .toast {
          position: sticky; bottom: 74px; margin: 0 16px 8px 16px; background: var(--ink-navy); color: #fff;
          padding: 10px 14px; border-radius: 10px; font-size: 13px; text-align: center; z-index: 40;
          animation: toastIn .2s ease;
        }
        @keyframes toastIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
        .day-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--ledger-line); }
        .day-dot.filled { background: var(--teal); }
        input[type="date"], input[type="time"], input[type="month"] { font-family: 'JetBrains Mono', monospace; font-size: 13px; }
        .upload-btn-wrap { position: relative; border-radius: 10px; overflow: hidden; }
        .upload-input-overlay {
          position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0;
          opacity: 0; cursor: pointer; -webkit-appearance: none; appearance: none; font-size: 16px;
        }
        .draft-banner {
          background: rgba(201,138,44,.12); border: 1px solid rgba(201,138,44,.4); border-radius: 10px;
          padding: 10px 12px; font-size: 12.5px; color: var(--ochre-dark); display: flex; align-items: center; justify-content: space-between; gap: 8px;
        }
      `}</style>

      <div className="flex flex-col mx-auto" style={{ maxWidth: 480, minHeight: "100vh" }}>
        {/* Header */}
        <div className="bg-navy" style={{ padding: "18px 18px 16px 18px" }}>
          <div className="flex items-start justify-between">
            <div>
              <h1 className="font-display" style={{ color: "var(--paper)", fontSize: 22, fontWeight: 700, lineHeight: 1.1 }}>
                Jurnal Kepengawasan
              </h1>
              <p style={{ color: "rgba(241,236,221,.6)", fontSize: 12, marginTop: 3 }}>
                Pengawas Sekolah &amp; Pengawas PAI
              </p>
            </div>
            <div className="font-mono text-right" style={{ color: "var(--ochre)", fontSize: 11 }}>
              {formatDateShort(todayStr())}
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1" style={{ paddingBottom: 90 }}>
          {!dataLoaded ? (
            <div className="flex items-center justify-center" style={{ padding: "60px 0", color: "var(--muted)" }}>
              <Loader2 size={18} className="animate-spin" style={{ marginRight: 8 }} />
              Memuat jurnal...
            </div>
          ) : (
            <>
              {activeTab === "agenda" && (
                <div className="px-4 pt-4 space-y-4">
                  <div className="ledger-card">
                    <div className="ledger-card-body p-4">
                      <p className="text-muted" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: .5 }}>Hari ini</p>
                      <p className="font-display text-navy" style={{ fontSize: 19, fontWeight: 600, marginTop: 2 }}>
                        {formatDateLong(todayStr())}
                      </p>
                      <p className="text-muted" style={{ fontSize: 13, marginTop: 6 }}>
                        {bulanIniCount} kegiatan tercatat bulan ini
                      </p>
                      <button className="btn-primary flex items-center justify-center gap-2 w-full" style={{ padding: "11px 0", marginTop: 14 }} onClick={startNewEntryToday}>
                        <Plus size={17} /> Catat Kegiatan Hari Ini
                      </button>
                    </div>
                  </div>

                  <div className="ledger-card">
                    <div className="ledger-card-body p-4">
                      <p className="field-label" style={{ marginBottom: 10 }}>7 Hari Terakhir</p>
                      <div className="flex justify-between">
                        {last7.map((d) => (
                          <div key={d.key} className="flex flex-col items-center gap-1">
                            <span className="text-muted font-mono" style={{ fontSize: 10 }}>{HARI[d.dow]}</span>
                            <span className={`day-dot ${d.has ? "filled" : ""}`} style={d.isToday ? { boxShadow: "0 0 0 2px var(--ochre)" } : {}}></span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2 px-1">
                      <p className="font-display text-navy" style={{ fontSize: 15, fontWeight: 600 }}>Kegiatan Terbaru</p>
                      {entries.length > 0 && (
                        <button className="text-teal" style={{ fontSize: 12, fontWeight: 600 }} onClick={() => setActiveTab("riwayat")}>
                          Lihat semua
                        </button>
                      )}
                    </div>
                    {recentEntries.length === 0 ? (
                      <EmptyState
                        text="Belum ada kegiatan tercatat. Mulai catat kegiatan pertama Anda."
                        actionLabel="Catat Kegiatan"
                        onAction={startNewEntryToday}
                      />
                    ) : (
                      <div className="space-y-2">
                        {recentEntries.map((e) => (
                          <div
                            key={e.id}
                            className="ledger-card"
                            style={{ cursor: "pointer" }}
                            onClick={() => {
                              setActiveTab("riwayat");
                              setExpandedId(e.id);
                              if (e.photoIds && e.photoIds.length) ensurePhotosLoaded(e.photoIds);
                            }}
                          >
                            <div className="ledger-card-body p-3 flex items-center justify-between gap-2">
                              <div style={{ minWidth: 0 }}>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-navy" style={{ fontSize: 12 }}>{formatDateShort(e.tanggal)}</span>
                                  <span className={`badge ${jenisBadgeClass(e.jenisKegiatan)}`}>{e.jenisKegiatan}</span>
                                </div>
                                <p style={{ fontSize: 13, marginTop: 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                  {e.sekolah}
                                </p>
                              </div>
                              {e.photoIds && e.photoIds.length > 0 && (
                                <span className="text-muted flex items-center gap-1" style={{ fontSize: 11, flexShrink: 0 }}>
                                  <Camera size={13} /> {e.photoIds.length}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === "catat" && (
                <div className="px-4 pt-4 space-y-4">
                  <div className="flex items-center justify-between px-1">
                    <p className="font-display text-navy" style={{ fontSize: 17, fontWeight: 600 }}>
                      {editingId ? "Sunting Kegiatan" : "Catat Kegiatan"}
                    </p>
                    {editingId && (
                      <button className="text-muted" style={{ fontSize: 12 }} onClick={resetForm}>
                        Batalkan sunting
                      </button>
                    )}
                  </div>

                  {draftNotice && !editingId && (
                    <div className="draft-banner">
                      <span>Draf yang belum tersimpan dipulihkan, termasuk foto yang sudah ditambahkan.</span>
                      <div className="flex items-center gap-2" style={{ flexShrink: 0 }}>
                        <button style={{ fontWeight: 700 }} onClick={discardDraft}>
                          Buang
                        </button>
                        <button style={{ fontWeight: 700 }} onClick={() => setDraftNotice(false)}>
                          Tutup
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="ledger-card">
                    <div className="ledger-card-body p-4 space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="field-label">Tanggal</label>
                          <input type="date" className="field-input" value={form.tanggal} onChange={(e) => setForm((f) => ({ ...f, tanggal: e.target.value }))} />
                        </div>
                        <div>
                          <label className="field-label">Jenis Kegiatan</label>
                          <select className="field-input" value={form.jenisKegiatan} onChange={(e) => setForm((f) => ({ ...f, jenisKegiatan: e.target.value }))}>
                            <option value="">Pilih...</option>
                            {JENIS_KEGIATAN.map((j) => (
                              <option key={j} value={j}>{j}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="field-label"><School size={12} style={{ display: "inline", marginRight: 4, marginBottom: 2 }} />Sekolah / Lokasi Kegiatan</label>
                        <input
                          type="text"
                          list="daftar-sekolah"
                          className="field-input"
                          placeholder="Nama sekolah binaan atau lokasi"
                          value={form.sekolah}
                          onChange={(e) => setForm((f) => ({ ...f, sekolah: e.target.value }))}
                        />
                        <datalist id="daftar-sekolah">
                          {daftarSekolah.map((s) => <option key={s} value={s} />)}
                        </datalist>
                      </div>

                      <div>
                        <label className="field-label"><User size={12} style={{ display: "inline", marginRight: 4, marginBottom: 2 }} />Guru PAI Terkait (opsional)</label>
                        <input
                          type="text"
                          list="daftar-guru"
                          className="field-input"
                          placeholder="Nama guru PAI"
                          value={form.guruPai}
                          onChange={(e) => setForm((f) => ({ ...f, guruPai: e.target.value }))}
                        />
                        <datalist id="daftar-guru">
                          {daftarGuru.map((g) => <option key={g} value={g} />)}
                        </datalist>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="field-label"><Clock size={12} style={{ display: "inline", marginRight: 4, marginBottom: 2 }} />Mulai</label>
                          <input type="time" className="field-input" value={form.waktuMulai} onChange={(e) => setForm((f) => ({ ...f, waktuMulai: e.target.value }))} />
                        </div>
                        <div>
                          <label className="field-label">Selesai</label>
                          <input type="time" className="field-input" value={form.waktuSelesai} onChange={(e) => setForm((f) => ({ ...f, waktuSelesai: e.target.value }))} />
                        </div>
                      </div>

                      <div>
                        <label className="field-label">Keterangan Harian</label>
                        <textarea
                          className="field-input"
                          rows={4}
                          placeholder="Tulis catatan singkat apa adanya tentang kegiatan ini..."
                          value={form.uraian}
                          onChange={(e) => setForm((f) => ({ ...f, uraian: e.target.value }))}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Upload foto */}
                  <div className="ledger-card">
                    <div className="ledger-card-body p-4">
                      <label className="field-label">Foto Kegiatan</label>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="upload-btn-wrap">
                          <div className="btn-ghost flex items-center justify-center gap-2 w-full" style={{ padding: "10px 0", opacity: photoBusy ? 0.5 : 1 }}>
                            <Camera size={16} /> Ambil Foto
                          </div>
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="upload-input-overlay"
                            onChange={handlePhotoSelect}
                            disabled={photoBusy}
                            aria-label="Ambil foto kegiatan dengan kamera"
                          />
                        </div>
                        <div className="upload-btn-wrap">
                          <div className="btn-ghost flex items-center justify-center gap-2 w-full" style={{ padding: "10px 0", opacity: photoBusy ? 0.5 : 1 }}>
                            <Images size={16} /> Dari Galeri
                          </div>
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            className="upload-input-overlay"
                            onChange={handlePhotoSelect}
                            disabled={photoBusy}
                            aria-label="Unggah foto kegiatan dari galeri"
                          />
                        </div>
                      </div>
                      {/* Input file diletakkan transparan tepat di atas tombol (bukan disembunyikan + dipicu lewat
                          label/ref.click()) sehingga ketukan mendarat langsung pada elemen <input> aslinya.
                          Pola ini yang paling konsisten dibuka di WebView Android/aplikasi Claude versi Android. */}
                      {photoBusy && (
                        <p className="text-muted flex items-center gap-1" style={{ fontSize: 12, marginTop: 8 }}>
                          <Loader2 size={13} className="animate-spin" /> Memproses foto...
                        </p>
                      )}
                      {formPhotos.length > 0 && (
                        <div className="grid grid-cols-3 gap-2" style={{ marginTop: 12 }}>
                          {formPhotos.map((p) => (
                            <div key={p.id} className="relative" style={{ aspectRatio: "1/1", borderRadius: 8, overflow: "hidden", border: "1px solid var(--ledger-line)" }}>
                              {p.dataUrl ? (
                                <img src={p.dataUrl} alt="Foto kegiatan" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                              ) : (
                                <div className="flex items-center justify-center" style={{ width: "100%", height: "100%", background: "var(--paper)" }}>
                                  <ImageOff size={16} className="text-muted" />
                                </div>
                              )}
                              <button
                                onClick={() => removeFormPhoto(p.id)}
                                className="flex items-center justify-center"
                                style={{ position: "absolute", top: 4, right: 4, width: 20, height: 20, borderRadius: "50%", background: "rgba(27,42,74,.75)", color: "#fff" }}
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* AI Suggestion */}
                  <div className="ledger-card" style={{ borderColor: "rgba(201,138,44,.5)" }}>
                    <div className="ledger-card-body p-4">
                      <div className="flex items-center justify-between">
                        <label className="field-label" style={{ marginBottom: 0 }}>Draf Catatan Laporan (Saran AI)</label>
                        <button className="flex items-center gap-1 text-ochre" style={{ fontSize: 12, fontWeight: 600 }} onClick={requestAISuggestion} disabled={aiLoading}>
                          {aiLoading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                          {aiLoading ? "Menyusun..." : "Minta Saran AI"}
                        </button>
                      </div>
                      {aiError && <p className="text-brick" style={{ fontSize: 12, marginTop: 6 }}>{aiError}</p>}
                      <textarea
                        className="field-input"
                        rows={5}
                        placeholder="Hasil saran AI akan muncul di sini dan dapat Anda sunting bebas."
                        value={form.catatanAI}
                        onChange={(e) => setForm((f) => ({ ...f, catatanAI: e.target.value }))}
                        style={{ marginTop: 10 }}
                      />
                      <p className="text-muted" style={{ fontSize: 11, marginTop: 6 }}>
                        Tinjau dan sesuaikan draf ini sebelum digunakan sebagai laporan resmi.
                      </p>
                    </div>
                  </div>

                  <button className="btn-primary flex items-center justify-center gap-2 w-full" style={{ padding: "13px 0", marginBottom: 8 }} onClick={saveEntry} disabled={saving}>
                    {saving ? <Loader2 size={17} className="animate-spin" /> : <Check size={17} />}
                    {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "Simpan Kegiatan"}
                  </button>
                </div>
              )}

              {activeTab === "riwayat" && (
                <div className="px-4 pt-4 space-y-3">
                  <p className="font-display text-navy px-1" style={{ fontSize: 17, fontWeight: 600 }}>Riwayat Kegiatan</p>

                  <div className="ledger-card">
                    <div className="ledger-card-body p-3 space-y-2">
                      <div className="flex items-center gap-2 field-input" style={{ padding: "6px 10px" }}>
                        <Search size={14} className="text-muted" />
                        <input
                          type="text"
                          placeholder="Cari sekolah, guru, atau catatan..."
                          value={filterSearch}
                          onChange={(e) => setFilterSearch(e.target.value)}
                          style={{ border: "none", outline: "none", width: "100%", fontSize: 13, background: "transparent" }}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input type="month" className="field-input" value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)} />
                        <select className="field-input" value={filterJenis} onChange={(e) => setFilterJenis(e.target.value)}>
                          <option value="Semua">Semua Jenis</option>
                          {JENIS_KEGIATAN.map((j) => <option key={j} value={j}>{j}</option>)}
                        </select>
                      </div>
                    </div>
                  </div>

                  {filteredEntries.length === 0 ? (
                    <EmptyState
                      text={entries.length === 0 ? "Belum ada kegiatan tercatat. Mulai catat kegiatan pertama Anda." : "Tidak ada kegiatan yang cocok dengan filter ini."}
                      actionLabel={entries.length === 0 ? "Catat Kegiatan" : null}
                      onAction={startNewEntryToday}
                    />
                  ) : (
                    <div className="space-y-2">
                      {filteredEntries.map((e) => (
                        <EntryCard
                          key={e.id}
                          entry={e}
                          expanded={expandedId === e.id}
                          onToggle={() => {
                            const willExpand = expandedId !== e.id;
                            setExpandedId(willExpand ? e.id : null);
                            if (willExpand && e.photoIds && e.photoIds.length) ensurePhotosLoaded(e.photoIds);
                          }}
                          photoCache={photoCache}
                          onEdit={() => startEdit(e)}
                          confirmDelete={confirmDeleteId === e.id}
                          onAskDelete={() => setConfirmDeleteId(e.id)}
                          onCancelDelete={() => setConfirmDeleteId(null)}
                          onConfirmDelete={() => deleteEntry(e.id)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === "ringkasan" && (
                <div className="px-4 pt-4 space-y-4">
                  <div className="flex items-center justify-between px-1">
                    <p className="font-display text-navy" style={{ fontSize: 17, fontWeight: 600 }}>Ringkasan</p>
                    <input type="month" className="field-input" style={{ width: "auto" }} value={ringkasanMonth} onChange={(e) => setRingkasanMonth(e.target.value)} />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <StatCard label="Total Kegiatan" value={ringkasanEntries.length} />
                    <StatCard label="Sekolah Dikunjungi" value={sekolahDikunjungi} />
                    <StatCard label="Foto Terlampir" value={totalFotoBulan} />
                  </div>

                  <div className="ledger-card">
                    <div className="ledger-card-body p-4">
                      <p className="field-label" style={{ marginBottom: 12 }}>Kegiatan per Jenis</p>
                      {jenisStats.length === 0 ? (
                        <p className="text-muted" style={{ fontSize: 13 }}>Belum ada kegiatan pada bulan ini.</p>
                      ) : (
                        <div className="space-y-2.5">
                          {jenisStats.map(([jenis, count]) => (
                            <div key={jenis}>
                              <div className="flex items-center justify-between" style={{ fontSize: 12, marginBottom: 3 }}>
                                <span>{jenis}</span>
                                <span className="font-mono text-muted">{count}</span>
                              </div>
                              <div style={{ height: 6, borderRadius: 4, background: "var(--paper)", overflow: "hidden" }}>
                                <div className="bg-teal" style={{ height: "100%", width: `${(count / maxJenisCount) * 100}%`, borderRadius: 4 }}></div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <button className="btn-ghost flex items-center justify-center gap-2 w-full" style={{ padding: "11px 0" }} onClick={exportRingkasanDoc} disabled={exportingDoc}>
                    {exportingDoc ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                    {exportingDoc ? "Menyiapkan berkas..." : "Unduh Ringkasan Bulanan (.doc)"}
                  </button>
                  <p className="text-muted text-center" style={{ fontSize: 11, marginTop: -6 }}>
                    Berkas akan menyertakan foto dokumentasi kegiatan bulan ini; semakin banyak foto, semakin besar ukurannya.
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {toastMsg && <div className="toast">{toastMsg}</div>}

        {showStamp && (
          <div className="stamp-overlay">
            <div className="stamp">
              <Check size={30} />
              <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: 1, marginTop: 4 }}>TERCATAT</span>
              <span style={{ fontSize: 9 }}>{formatDateShort(todayStr())}</span>
            </div>
          </div>
        )}

        {/* Bottom nav */}
        <div className="bg-navy sticky bottom-0 flex justify-around" style={{ padding: "8px 4px 10px 4px" }}>
          <NavButton icon={CalendarDays} label="Agenda" active={activeTab === "agenda"} onClick={() => setActiveTab("agenda")} />
          <NavButton icon={NotebookPen} label="Catat" active={activeTab === "catat"} onClick={() => setActiveTab("catat")} />
          <NavButton icon={HistoryIcon} label="Riwayat" active={activeTab === "riwayat"} onClick={() => setActiveTab("riwayat")} />
          <NavButton icon={BarChart3} label="Ringkasan" active={activeTab === "ringkasan"} onClick={() => setActiveTab("ringkasan")} />
        </div>
      </div>
    </div>
  );
}

function NavButton({ icon: Icon, label, active, onClick }) {
  return (
    <button className={`nav-btn ${active ? "active" : ""} flex flex-col items-center gap-1`} style={{ padding: "4px 14px" }} onClick={onClick}>
      <Icon size={20} />
      <span style={{ fontSize: 10, fontWeight: 600 }}>{label}</span>
    </button>
  );
}

function StatCard({ label, value }) {
  return (
    <div className="ledger-card">
      <div className="ledger-card-body p-3" style={{ paddingLeft: 14 }}>
        <p className="font-mono text-navy" style={{ fontSize: 20, fontWeight: 600 }}>{value}</p>
        <p className="text-muted" style={{ fontSize: 10.5, marginTop: 2 }}>{label}</p>
      </div>
    </div>
  );
}

function EmptyState({ text, actionLabel, onAction }) {
  return (
    <div className="ledger-card">
      <div className="ledger-card-body p-6 text-center">
        <p className="text-muted" style={{ fontSize: 13 }}>{text}</p>
        {actionLabel && (
          <button className="btn-primary" style={{ padding: "9px 18px", fontSize: 13, marginTop: 12 }} onClick={onAction}>
            {actionLabel}
          </button>
        )}
      </div>
    </div>
  );
}

function EntryCard({ entry, expanded, onToggle, photoCache, onEdit, confirmDelete, onAskDelete, onCancelDelete, onConfirmDelete }) {
  return (
    <div className="ledger-card">
      <div className="ledger-card-body p-3">
        <div className="flex items-center justify-between gap-2" style={{ cursor: "pointer" }} onClick={onToggle}>
          <div style={{ minWidth: 0 }}>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-navy" style={{ fontSize: 12 }}>{formatDateShort(entry.tanggal)}</span>
              <span className={`badge ${jenisBadgeClass(entry.jenisKegiatan)}`}>{entry.jenisKegiatan}</span>
            </div>
            <p className="flex items-center gap-1" style={{ fontSize: 13, marginTop: 5 }}>
              <MapPin size={12} className="text-muted" style={{ flexShrink: 0 }} />
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{entry.sekolah}</span>
            </p>
          </div>
          <div className="flex items-center gap-2" style={{ flexShrink: 0 }}>
            {entry.photoIds && entry.photoIds.length > 0 && (
              <span className="text-muted flex items-center gap-1" style={{ fontSize: 11 }}>
                <Camera size={13} /> {entry.photoIds.length}
              </span>
            )}
            {expanded ? <ChevronUp size={16} className="text-muted" /> : <ChevronDown size={16} className="text-muted" />}
          </div>
        </div>

        {expanded && (
          <div style={{ marginTop: 12, borderTop: "1px dashed var(--ledger-line)", paddingTop: 12 }} className="space-y-3">
            {entry.guruPai && (
              <p style={{ fontSize: 13 }} className="flex items-center gap-1"><User size={12} className="text-muted" /> {entry.guruPai}</p>
            )}
            {(entry.waktuMulai || entry.waktuSelesai) && (
              <p style={{ fontSize: 13 }} className="flex items-center gap-1 font-mono">
                <Clock size={12} className="text-muted" /> {entry.waktuMulai}{entry.waktuSelesai ? ` - ${entry.waktuSelesai}` : ""}
              </p>
            )}
            {entry.uraian && (
              <div>
                <p className="text-muted" style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase" }}>Keterangan Harian</p>
                <p style={{ fontSize: 13.5, marginTop: 3, whiteSpace: "pre-wrap" }}>{entry.uraian}</p>
              </div>
            )}
            {entry.catatanAI && (
              <div>
                <p className="text-ochre" style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase" }}>Catatan Laporan</p>
                <p style={{ fontSize: 13.5, marginTop: 3, whiteSpace: "pre-wrap" }}>{entry.catatanAI}</p>
              </div>
            )}
            {entry.photoIds && entry.photoIds.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {entry.photoIds.map((id) =>
                  photoCache[id] ? (
                    <img key={id} src={photoCache[id]} alt="Foto kegiatan" style={{ width: "100%", aspectRatio: "1/1", objectFit: "cover", borderRadius: 8, border: "1px solid var(--ledger-line)" }} />
                  ) : (
                    <div key={id} className="flex items-center justify-center" style={{ aspectRatio: "1/1", borderRadius: 8, background: "var(--paper)" }}>
                      <Loader2 size={14} className="animate-spin text-muted" />
                    </div>
                  )
                )}
              </div>
            )}

            <div className="flex items-center gap-2" style={{ paddingTop: 4 }}>
              <button className="btn-ghost flex items-center justify-center gap-1" style={{ padding: "7px 12px", fontSize: 12, flex: 1 }} onClick={onEdit}>
                <Pencil size={13} /> Sunting
              </button>
              {!confirmDelete ? (
                <button className="btn-ghost flex items-center justify-center gap-1 text-brick" style={{ padding: "7px 12px", fontSize: 12, flex: 1 }} onClick={onAskDelete}>
                  <Trash2 size={13} /> Hapus
                </button>
              ) : (
                <div className="flex items-center gap-1" style={{ flex: 1 }}>
                  <button className="flex-1" style={{ padding: "7px 8px", fontSize: 12, borderRadius: 8, background: "var(--brick)", color: "#fff" }} onClick={onConfirmDelete}>
                    Yakin?
                  </button>
                  <button className="btn-ghost" style={{ padding: "7px 8px", fontSize: 12 }} onClick={onCancelDelete}>
                    Batal
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
