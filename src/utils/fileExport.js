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
    
    // --- KAMUS DESKRIPSI RULE (DIREVISI DENGAN ISTILAH FTTT PROFESIONAL) ---
    const ruleDescriptions = {
        // Basic Formatting
        "R5_LENGTH": "Format Salah: Panjang karakter STRNO tidak sesuai standar",
        "R7_ABCKZ": "Format Salah: Kode ABCKZ tidak sesuai dengan tipe STRNO",
        "R9_DUPLICATE": "Duplikasi Data: Ditemukan STRNO ganda",
        "R12_WORK_CENTER": "Master Data: Kombinasi ARBPL dan STORT tidak valid",

        // PID Consistency & Cross Check
        "R10_CROSS_CHECK": "Inkonsistensi Data: Item display_ring tidak tercatat di below_ring",
        "R11_PID_CONSISTENCY": "Inkonsistensi PID: Jumlah core berubah antar Segmen yang terhubung",
        "R13_ANCHOR_PID_MISSING": "Inkonsistensi PID: Target PID tidak ditemukan pada data Core",
        "R14_ANCHOR_START": "Inkonsistensi PID: Target PID tidak berada di Segmen awal",
        "R15_ANCHOR_SEGMENT_MISSING": "Inkonsistensi PID: Ada Segmen yang tidak dilewati Target PID",
        "R16_ANTI_SPLIT": "Inkonsistensi PID: Alokasi core terputus oleh core kosong",
        "R16_ANTI_SPLIT_WARN": "Peringatan PID: Alokasi core diselingi oleh Project/PID lain",
        "R18_HIGH_OCCUPANCY": "Peringatan PID: Penggunaan >4 core dalam satu Segmen",

        // Sequential Anomalies
        "R17_SEQUENTIAL_START": "Anomali Sekuens: Penomoran Elemen (KU/JC/dsb) tidak dimulai dari 01",
        "R17_OC_START_00": "Peringatan Sekuens: Penomoran Elemen OC dimulai dari 00 (Verifikasi kepemilikan Telkom)",
        "R17_SEQUENTIAL_GAP": "Anomali Sekuens: Terdapat lompatan (gap) pada penomoran Elemen",

        // Connectivity & Topology
        "R19_CONNECTIVITY": "Konektivitas Terputus: Titik FE dan NE antar Segmen tidak tersambung",
        "R19_CONNECTIVITY_WARN": "Toleransi Konektivitas: Segmen terputus (Toleransi maks 2 error R19)",
        "R20_DISPLAY_CHAIN": "Konektivitas Terputus: Rantai urutan pada display_ring terputus",
        "R21_SEGMENT_NAMING": "Format Salah: Penamaan Segmen wajib mengandung OTB/ODC/ODP/CLOSURE/KABEL",

        // Node Types & Device Standards
        "R22_NODE_TYPE": "Standar Perangkat: Titik terminasi (NE/FE) bukan OTB, ODC, atau ODP",
        "R22_NODE_TYPE_CHAIN": "Standar Perangkat: Jalur berakhir di CLOSURE tanpa ada titik terminasi utama",
        "R22_ODP_WARNING": "Peringatan Perangkat: Penggunaan ODP terdeteksi di ujung jalur"
    };

    pKeys.forEach((key, idx) => {
        const item = appState.processed[key];
        
        // Setup Cek Asset
        const cekAsset = item.status === 'PASS' ? "Done Upload SAP" : "NY OK";
        
        // Setup Verify Status
        const verifyStatus = GameSystem.isVerified(item.pid) ? "Verified" : "Unverified";
        
        // --- GROUPING RULES DENGAN DESKRIPSI SINGKAT & TARGET EXTRACTION ---
        let remarksArr = [];

        // Fungsi bantu untuk menghitung/mengelompokkan isu beserta ekstraksi target (PID/Elemen)
        const groupIssues = (issues, prefix) => {
            if (!issues || issues.length === 0) return [];
            const ruleData = {};
            
            issues.forEach(i => {
                if (!ruleData[i.Rule]) {
                    ruleData[i.Rule] = { count: 0, items: new Set() };
                }
                ruleData[i.Rule].count++;
                
                // Ekstraksi PID atau Elemen
                let identifier = "";
                
                // 1. Deteksi Elemen (Mencari teks berakhiran -JC01, -KU02, dll)
                const elemMatch = i.Message.match(/[A-Z0-9_-]+(-[A-Z]{2}\d{2})\b/i);
                
                // 2. Deteksi PID (Mencari format contoh: PT12345, atau dalam tanda kutip setelah kata PID)
                const pidMatch = i.Message.match(/PID\s*'([^']+)'/i) || i.Message.match(/PID\s+([A-Z0-9_]+)/i);

                if (elemMatch) {
                    identifier = elemMatch[0].slice(-5); // Ambil 5 karakter terakhir, misal: "-JC01"
                } else if (pidMatch) {
                    identifier = pidMatch[1];
                } else {
                    // Fallback: Cari text di dalam tanda kutip tunggal (misal nama segmen yang bermasalah)
                    const quoteMatch = i.Message.match(/'([^']+)'/);
                    if (quoteMatch) {
                        const val = quoteMatch[1];
                        if (val.length > 20) identifier = val.slice(-5);
                        else identifier = val;
                    }
                }

                if (identifier && identifier !== "EMPTY_CORE") {
                    ruleData[i.Rule].items.add(identifier);
                }
            });

            return Object.entries(ruleData).map(([rule, data]) => {
                const desc = ruleDescriptions[rule] || rule;
                const itemStr = data.items.size > 0 ? ` {Target: ${Array.from(data.items).join(', ')}}` : "";
                return `${prefix} ${desc}${itemStr} (${data.count}x)`;
            });
        };

        // --- FILTERING LOGIC SESUAI INSTRUKSI ---
        if (item.status === 'FAIL') {
            // Jika FAIL, HANYA masukkan Error. Warning diabaikan.
            remarksArr.push(...groupIssues(item.errors, "[ERR]"));
        } else if (item.status === 'WARNING') {
            // Jika WARNING, masukkan pesan Warning
            remarksArr.push(...groupIssues(item.warnings, "[WARN]"));
        } else if (item.status === 'PASS') {
            // Jika PASS, cek apakah ada toleransi R19. Jika ada, singkat pesannya.
            if (item.toleratedRemarks && item.toleratedRemarks.length > 0) {
                remarksArr.push("Toleransi Konektivitas Below_ring");
            }
        }
        
        // Buat string gabungan untuk MAIN REMARKS
        let mainRemarks = remarksArr.length > 0 ? remarksArr.join(" || ") : "OK";
        
        // Pengaman absolut: Potong paksa jika masih lebih dari 30.000 karakter
        if (mainRemarks.length > 30000) {
            mainRemarks = mainRemarks.substring(0, 30000) + "... [TEXT TRUNCATED DUE TO EXCEL LIMITS]";
        // Menggunakan pemisah " || " agar mudah di-Text-to-Columns dengan rumus Excel
        let mainRemarks = remarksArr.length > 0 ? remarksArr.join(" || ") : "OK";
        
        // Pengaman absolut: Potong paksa jika masih lebih dari 30.000 karakter
        if (mainRemarks.length > 30000) {
            mainRemarks = mainRemarks.substring(0, 30000) + "... [TEXT TRUNCATED DUE TO EXCEL LIMITS]";
        }

        // Buat base object (kolom-kolom utama) termasuk MAIN REMARKS
        let rowData = {
            "No": idx + 1,
            "Project ID": item.pid || "-",
            "Cek Asset": cekAsset,
            "Remarks": mainRemarks
        };

        // Otomatis pecah remarks menjadi kolom "Remark 1", "Remark 2", dst.
        if (remarksArr.length > 0) {
            remarksArr.forEach((rm, i) => {
                let safeRemark = rm;
                if (safeRemark.length > 30000) {
                    safeRemark = safeRemark.substring(0, 30000) + "... [TEXT TRUNCATED]";
                }
                // Menambahkan key dinamis ke objek
                rowData[`Remark ${i + 1}`] = safeRemark;
            });
        }

        reportData.push(rowData);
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
