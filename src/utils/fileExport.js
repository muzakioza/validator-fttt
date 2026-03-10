/**
 * src/utils/fileExport.js
 * Menangani semua logika pengunduhan file (Excel & TXT) dari tab Validator dan Batcher.
 */

import { appState, batcherState } from '../state/store.js';
import { showToast } from '../ui/modals.js';
import { GameSystem } from '../state/gamification.js';

// --- Helper Internal untuk Memicu Download ---
function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

// --- FUNGSI EXPORT SAP TXT ---

export function downloadSapTxt(fileName) {
    const item = appState.processed[fileName];
    if (!item || !item.sapTxt) {
        showToast("Error: Data SAP TXT tidak ditemukan untuk file ini.", "error");
        return;
    }
    const blob = new Blob([item.sapTxt], { type: "text/plain" });
    const outName = fileName.replace(/\.[^/.]+$/, "") + "_SAP.txt";
    triggerDownload(blob, outName);
    showToast(`SAP TXT downloaded: ${outName}`, "success");
}

export function downloadSapMerge() {
    const pKeys = appState.processedKeys;
    if (pKeys.length === 0) return showToast("Antrean kosong.", "error");

    let combinedTxt = "";
    let count = 0;
    
    // Merge hanya mengambil data dari baris ke-2 (menghilangkan header) untuk file ke-2 dst.
    pKeys.forEach((key, idx) => {
        const item = appState.processed[key];
        if (item && item.status === 'PASS' && item.sapTxt) {
            const lines = item.sapTxt.split('\r\n');
            if (count === 0) {
                // File pertama: Ambil semua termasuk header
                combinedTxt += lines.join('\r\n') + '\r\n';
            } else {
                // File berikutnya: Ambil data mulai baris ke-2 (index 1)
                if (lines.length > 1) {
                    combinedTxt += lines.slice(1).join('\r\n') + '\r\n';
                }
            }
            count++;
        }
    });

    if (count === 0) {
        return showToast("Tidak ada file berstatus PASS untuk di-merge.", "error");
    }

    const customNameEl = document.getElementById('sapMergedFilename');
    let outName = customNameEl && customNameEl.value.trim() !== "" ? customNameEl.value.trim() : "SAP_MERGED_PASS.txt";
    if (!outName.toLowerCase().endsWith('.txt')) outName += '.txt';

    const blob = new Blob([combinedTxt.trimEnd()], { type: "text/plain" });
    triggerDownload(blob, outName);
    showToast(`Merged ${count} files into ${outName}`, "success");
}

export function downloadSapBatch(mode) {
    const pKeys = appState.processedKeys;
    if(pKeys.length === 0) return showToast("Queue is empty", "error");

    let count = 0;
    pKeys.forEach(key => {
        const item = appState.processed[key];
        if(!item || !item.sapTxt) return;
        
        if (mode === 'all' || (mode === 'pass' && item.status === 'PASS')) {
            const blob = new Blob([item.sapTxt], { type: "text/plain" });
            const outName = key.replace(/\.[^/.]+$/, "") + "_SAP.txt";
            // Beri jeda sedikit agar browser tidak memblokir multiple download
            setTimeout(() => triggerDownload(blob, outName), count * 300);
            count++;
        }
    });

    if(count > 0) showToast(`Started downloading ${count} SAP TXT files`, "success");
    else showToast("No matching files found to download", "error");
}

// --- FUNGSI EXPORT EXCEL VALIDATOR (BATCH DOWNLOAD) ---

export function downloadBatch(mode) {
    const pKeys = appState.processedKeys;
    if(pKeys.length === 0) return showToast("Queue is empty", "error");

    let count = 0;
    pKeys.forEach(key => {
        const item = appState.processed[key];
        if(!item || !item.wb) return;

        let shouldDownload = false;
        if(mode === 'all') shouldDownload = true;
        else if(mode === 'pass' && item.status === 'PASS') shouldDownload = true;
        else if(mode === 'fail' && item.status === 'FAIL') shouldDownload = true;

        if (shouldDownload) {
            const wbOut = window.XLSX.write(item.wb, { bookType: 'xlsx', type: 'array' });
            const blob = new Blob([wbOut], { type: "application/octet-stream" });
            setTimeout(() => triggerDownload(blob, `VALIDATED_v4_${key}`), count * 300);
            count++;
        }
    });

    if(count > 0) showToast(`Started downloading ${count} Excel files`, "success");
    else showToast("No matching files found to download", "error");
}

export function downloadReport() {
    const pKeys = appState.processedKeys;
    if(pKeys.length === 0) return showToast("Queue is empty", "error");

    const reportData = [];
    
    // --- KAMUS DESKRIPSI RULE (USER-FRIENDLY UNTUK VENDOR) ---
    const ruleDescriptions = {
        "R5_LENGTH": "Panjang karakter STRNO salah",
        "R7_ABCKZ": "Kode ABCKZ tidak sesuai STRNO",
        "R9_DUPLICATE": "Ada duplikat STRNO",
        "R10_CROSS_CHECK": "Item display_ring tidak ada di below_ring",
        "R11_PID_CONSISTENCY": "Jumlah core PID beda antar segmen",
        "R12_WORK_CENTER": "ARBPL dan STORT tidak cocok",
        "R13_ANCHOR_PID_MISSING": "PID (dari nama file) tidak ditemukan",
        "R14_ANCHOR_START": "PID utama tidak ada di Segmen awal",
        "R15_ANCHOR_SEGMENT_MISSING": "Ada segmen tanpa PID utama",
        "R16_ANTI_SPLIT": "PID terputus oleh core kosong",
        "R16_ANTI_SPLIT_WARN": "PID diselingi project lain",
        "R17_SEQUENTIAL_START": "Urutan aset anak salah awalan",
        "R17_OC_START_00": "Aset ODC dimulai dari 00",
        "R17_SEQUENTIAL_GAP": "Ada nomor urutan (gap) terlewat",
        "R18_HIGH_OCCUPANCY": "Pemakaian core terlalu banyak (>4)",
        "R19_CONNECTIVITY": "Konektivitas antar segmen putus",
        "R19_CONNECTIVITY_WARN": "Konektivitas putus (Batas toleransi)",
        "R20_DISPLAY_CHAIN": "Jalur urutan display_ring putus",
        "R21_SEGMENT_NAMING": "Format nama segmen tidak valid",
        "R22_NODE_TYPE": "Node ujung (NE/FE) bukan OTB/ODC/ODP",
        "R22_NODE_TYPE_CHAIN": "Jalur CLOSURE tanpa titik utama",
        "R22_ODP_WARNING": "Pakai ODP di ujung jalur"
    };

    pKeys.forEach((key, idx) => {
        const item = appState.processed[key];
        
        // Setup Cek Asset
        const cekAsset = item.status === 'PASS' ? "Done Upload SAP" : "NY OK";
        
        // Setup Verify Status
        const verifyStatus = GameSystem.isVerified(item.pid) ? "Verified" : "Unverified";
        
        // --- FIX: GROUPING RULES DENGAN DESKRIPSI SINGKAT ---
        let remarksArr = [];

        // Fungsi bantu untuk menghitung/mengelompokkan isu berdasarkan nama Rule
        const groupIssues = (issues, prefix) => {
            if (!issues || issues.length === 0) return [];
            const counts = {};
            issues.forEach(i => {
                counts[i.Rule] = (counts[i.Rule] || 0) + 1;
            });
            // Hasil: "[ERR] Item display_ring tidak ada di below_ring (15x)"
            return Object.entries(counts).map(([rule, count]) => {
                const desc = ruleDescriptions[rule] || rule; // Ambil deskripsi, jika tidak ada fallback ke Rule Code
                return `${prefix} ${desc} (${count}x)`;
            });
        };

        remarksArr.push(...groupIssues(item.errors, "[ERR]"));
        remarksArr.push(...groupIssues(item.warnings, "[WARN]"));
        
        // --- TAMBAHAN BARU: Masukkan Tolerated Remarks R19 jika ada ---
        if (item.toleratedRemarks && item.toleratedRemarks.length > 0) {
            remarksArr.push(...item.toleratedRemarks);
        }
        
        let remarks = remarksArr.length > 0 ? remarksArr.join(" | ") : "OK";
        
        // Pengaman absolut: Potong paksa jika masih lebih dari 30.000 karakter
        if (remarks.length > 30000) {
            remarks = remarks.substring(0, 30000) + "... [TEXT TRUNCATED DUE TO EXCEL LIMITS]";
        }
        // -----------------------------------------------

        reportData.push({
            "No": idx + 1,
            "Project ID": item.pid || "-",
            "Cek Asset": cekAsset,
            "Status": item.status,
            "Total Error": item.errors ? item.errors.length : 0,
            "Total Warning": item.warnings ? item.warnings.length : 0,
            "Manually": item.isManuallyOverridden ? "YES" : "NO",
            "Verify Status": verifyStatus,
            "Original Status": item.originalStatus || "-",
            "Remarks": remarks
        });
    });

    const ws = window.XLSX.utils.json_to_sheet(reportData);
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, "Summary_Report");
    
    try {
        const wbOut = window.XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([wbOut], { type: "application/octet-stream" });
        triggerDownload(blob, "Validation_Summary_Report.xlsx");
    } catch (error) {
        showToast("Gagal membuat report: " + error.message, "error");
        console.error("SheetJS Export Error:", error);
    }
}

// --- FUNGSI EXPORT BATCHER MANIFEST ---

export function downloadManifest() {
    if (batcherState.targetFiles.size === 0 && batcherState.folderMap.size === 0) {
        showToast("No data to report.", "error");
        return;
    }

    const wb = window.XLSX.utils.book_new();
    
    // 1. Matched Files Sheet
    const matchedData = [];
    batcherState.batches.forEach((batch, bIdx) => {
        batch.forEach(f => {
            matchedData.push({
                "Batch Number": bIdx + 1,
                "Filename": f.name,
                "Size (KB)": (f.size / 1024).toFixed(1)
            });
        });
    });
    
    if(matchedData.length > 0) {
        const wsMatched = window.XLSX.utils.json_to_sheet(matchedData);
        window.XLSX.utils.book_append_sheet(wb, wsMatched, "Matched_Files");
    }

    // 2. Missing Files Sheet
    if(batcherState.missingFiles && batcherState.missingFiles.length > 0) {
        const missingData = batcherState.missingFiles.map(name => ({ "Target File / PID": name, "Status": "MISSING" }));
        const wsMissing = window.XLSX.utils.json_to_sheet(missingData);
        window.XLSX.utils.book_append_sheet(wb, wsMissing, "Missing_Files");
    }

    if(wb.SheetNames.length === 0) {
        showToast("No data to generate manifest.", "error");
        return;
    }

    const wbOut = window.XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbOut], { type: "application/octet-stream" });
    triggerDownload(blob, "Batcher_Manifest_Report.xlsx");
}
