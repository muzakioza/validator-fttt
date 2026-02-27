import { appState, recalculateStats } from '../state/store.js';
import { updateTableRowVerifiedStatus, updateDashboardUI } from '../services/validatorService.js';
import { filterTable, renderDisplayRingTable, renderErrorTable, isEditMode } from './tables.js';
import { GameSystem } from '../state/gamification.js';
import { showToast } from './modals.js';

let currentScale = 1;
let isDragging = false;
let startX, startY, scrollLeft, scrollTop;

export function initVisualizerEvents() {
    const modal = document.getElementById('vizModal');
    const btnClose = document.getElementById('btnCloseModal');
    const btnNext = document.getElementById('btnModalNext');
    const btnPrev = document.getElementById('btnModalPrev');
    const container = document.getElementById('viz-scroll-container');

    if (btnClose) {
        btnClose.addEventListener('click', closeVisualizer);
    }

    // Navigasi Tab (Viz, Display, Data, Errors)
    const tabs = ['viz', 'display', 'data', 'errors'];
    tabs.forEach(tab => {
        const btn = document.getElementById(`tab-${tab}`);
        if (btn) {
            btn.addEventListener('click', () => {
                tabs.forEach(t => {
                    document.getElementById(`tab-${t}`).classList.remove('active', 'text-mitratel-red');
                    document.getElementById(`tab-${t}`).classList.add('text-gray-500', 'dark:text-gray-400');
                    document.getElementById(`content-${t}`).classList.add('hidden');
                });
                btn.classList.add('active', 'text-mitratel-red');
                btn.classList.remove('text-gray-500', 'dark:text-gray-400');
                document.getElementById(`content-${tab}`).classList.remove('hidden');
            });
        }
    });

    // Kontrol Zoom (Topology)
    document.getElementById('btnZoomIn')?.addEventListener('click', () => {
        currentScale = Math.min(currentScale + 0.2, 3);
        document.getElementById('viz-scale-container').style.transform = `scale(${currentScale})`;
    });
    
    document.getElementById('btnZoomOut')?.addEventListener('click', () => {
        currentScale = Math.max(currentScale - 0.2, 0.2);
        document.getElementById('viz-scale-container').style.transform = `scale(${currentScale})`;
    });
    
    document.getElementById('btnZoomReset')?.addEventListener('click', () => {
        currentScale = 1;
        document.getElementById('viz-scale-container').style.transform = `scale(1)`;
    });

    // Mouse Drag untuk Panning Topology
    if (container) {
        container.addEventListener('mousedown', (e) => {
            isDragging = true;
            container.style.cursor = 'grabbing';
            startX = e.pageX - container.offsetLeft;
            startY = e.pageY - container.offsetTop;
            scrollLeft = container.scrollLeft;
            scrollTop = container.scrollTop;
        });
        
        container.addEventListener('mouseleave', () => {
            isDragging = false;
            container.style.cursor = 'grab';
        });
        
        container.addEventListener('mouseup', () => {
            isDragging = false;
            container.style.cursor = 'grab';
        });
        
        container.addEventListener('mousemove', (e) => {
            if (!isDragging) return;
            e.preventDefault();
            const x = e.pageX - container.offsetLeft;
            const y = e.pageY - container.offsetTop;
            const walkX = (x - startX) * 1.5; // Kecepatan Scroll
            const walkY = (y - startY) * 1.5;
            container.scrollLeft = scrollLeft - walkX;
            container.scrollTop = scrollTop - walkY;
        });
    }

    // Global Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
        const vizModal = document.getElementById('vizModal');
        if (vizModal && !vizModal.classList.contains('hidden')) {
            
            // --- MENCEGAH KONFLIK SHORTCUT SAAT EDIT MODE ---
            // Jika target adalah elemen yang bisa diedit (cell tabel, input text, dsb),
            // ATAU jika isEditMode sedang aktif dari tombol, kita abaikan shortcut-nya.
            if (e.target.isContentEditable || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || isEditMode) {
                // Pengecualian: Izinkan tombol Escape (Esc) untuk tetap berfungsi menutup modal
                if (e.key !== 'Escape') {
                    return; 
                }
            }

            // Eksekusi Shortcut normal
            switch (e.key.toLowerCase()) {
                case 'arrowleft':
                    if (btnPrev && !btnPrev.disabled) btnPrev.click();
                    break;
                case 'arrowright':
                    if (btnNext && !btnNext.disabled) btnNext.click();
                    break;
                case 'escape':
                    closeVisualizer();
                    break;
                case '1': document.getElementById('tab-viz')?.click(); break;
                case '2': document.getElementById('tab-display')?.click(); break;
                case '3': document.getElementById('tab-data')?.click(); break;
                case '4': document.getElementById('tab-errors')?.click(); break;
                case 'f': document.getElementById('btnForceToggleViz')?.click(); break;
                case 'v': document.getElementById('btnVerifyStructure')?.click(); break;
                case '=': 
                case '+': document.getElementById('btnZoomIn')?.click(); break;
                case '-': document.getElementById('btnZoomOut')?.click(); break;
                case 'w': if (container) container.scrollTop -= 50; break;
                case 's': if (container) container.scrollTop += 50; break;
                case 'a': if (container) container.scrollLeft -= 50; break;
                case 'd': if (container) container.scrollLeft += 50; break;
            }
        }
    });
}

export function openVisualizer(fileName) {
    const item = appState.processed[fileName];
    if (!item) return;

    appState.currentFileIndex = appState.processedKeys.indexOf(fileName);
    appState.currentData = item.belowData;
    appState.targetPID = item.pid;
    
    // Terapkan Filter & Render Ulang Tabel Tenant
    filterTable();

    document.getElementById('modalFileName').innerText = item.fileName;
    document.getElementById('targetPidDisplay').innerText = `Target: ${item.pid}`;
    
    const badge = document.getElementById('vizStatusBadge');
    if (item.status === 'PASS') {
        badge.className = "font-bold text-xs px-2 py-1 rounded uppercase bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300";
    } else if (item.status === 'WARNING') {
        badge.className = "font-bold text-xs px-2 py-1 rounded uppercase bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300";
    } else {
        badge.className = "font-bold text-xs px-2 py-1 rounded uppercase bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300";
    }
    
    let manualHtml = item.isManuallyOverridden ? ` <span class="text-[9px] ml-1 opacity-70 border border-current px-1 rounded"><i class="fa-solid fa-gavel"></i> Override</span>` : '';
    badge.innerHTML = item.status + manualHtml;

    // Persiapkan Data Tab Tabel
    renderErrorTable([...item.errors, ...(item.warnings || [])]);
    renderDisplayRingTable(item.displayData);

    // Persiapkan Tab SVG Topology
    generateSVG(item.displayData, item.belowData, item.pid);

    // Setup Navigasi File Prev/Next
    const btnPrev = document.getElementById('btnModalPrev');
    const btnNext = document.getElementById('btnModalNext');
    
    btnPrev.disabled = appState.currentFileIndex === 0;
    btnNext.disabled = appState.currentFileIndex === appState.processedKeys.length - 1;

    btnPrev.onclick = () => {
        if (appState.currentFileIndex > 0) openVisualizer(appState.processedKeys[appState.currentFileIndex - 1]);
    };
    btnNext.onclick = () => {
        if (appState.currentFileIndex < appState.processedKeys.length - 1) openVisualizer(appState.processedKeys[appState.currentFileIndex + 1]);
    };

    // Tombol Toggle Status Force
    const btnForce = document.getElementById('btnForceToggleViz');
    if(btnForce) {
        const toggleIcon = item.status === 'PASS' ? 'fa-thumbs-down' : 'fa-thumbs-up';
        const toggleText = item.status === 'PASS' ? 'Force Fail' : 'Force Pass';
        btnForce.innerHTML = `<i class="fa-solid ${toggleIcon}"></i> ${toggleText}`;
        btnForce.onclick = () => {
            if(window.appActions && window.appActions.toggleForceStatus) {
                window.appActions.toggleForceStatus(fileName);
                openVisualizer(fileName); // Reload
            }
        };
    }

    // Tombol Verify
    const btnVerify = document.getElementById('btnVerifyStructure');
    if(btnVerify) {
        if (GameSystem.isVerified(item.pid)) {
            btnVerify.innerHTML = `<i class="fa-solid fa-check-circle"></i> Verified`;
            btnVerify.className = "flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wide border transition-all bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-900/30 dark:border-emerald-700 dark:text-emerald-400";
            btnVerify.onclick = () => {
                GameSystem.unverifyPID(item.pid);
                updateTableRowVerifiedStatus(item.rowId, item.pid);
                openVisualizer(fileName); // Reload
            };
        } else {
            btnVerify.innerHTML = `<i class="fa-regular fa-circle"></i> Mark Verified`;
            btnVerify.className = "flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wide border transition-all bg-white border-gray-200 text-slate-700 hover:bg-emerald-50 hover:text-emerald-600 hover:border-emerald-200 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-emerald-900/20 dark:hover:text-emerald-400";
            btnVerify.onclick = () => {
                GameSystem.verifyPID(item.pid);
                updateTableRowVerifiedStatus(item.rowId, item.pid);
                showToast("Structure marked as Verified!", "success");
                openVisualizer(fileName); // Reload
            };
        }
    }

    // Reset Zoom Topology
    currentScale = 1;
    document.getElementById('viz-scale-container').style.transform = `scale(1)`;
    document.getElementById('vizModal').classList.remove('hidden');
    document.body.style.overflow = 'hidden'; 
    document.getElementById('tab-viz').click(); 
}

export function closeVisualizer() {
    // Jika User masih di Edit Mode saat menutup modal, kita matikan Edit Mode
    if (isEditMode && typeof window.appActions?.toggleEditMode === 'function') {
        window.appActions.toggleEditMode();
    }
    
    document.getElementById('vizModal').classList.add('hidden');
    document.body.style.overflow = '';
}

// ==========================================
// GENERATE SVG TOPOLOGY LOGIC
// ==========================================

export function generateSVG(displayData, belowData, targetPid) {
    const scaleContainer = document.getElementById('viz-scale-container');
    
    if (!displayData || displayData.length === 0) {
        scaleContainer.innerHTML = `
            <div class="flex flex-col items-center justify-center h-full text-gray-400 mt-20 gap-3">
                <i class="fa-solid fa-link-slash text-5xl opacity-50"></i>
                <p class="font-medium text-lg">Topology Not Available</p>
                <p class="text-sm">Sheet 'display_ring' missing or empty.</p>
            </div>`;
        return;
    }

    let svgContent = `<svg width="100%" height="100%" style="min-width:1200px; min-height:800px; overflow:visible;">`;
    
    // SVG Definitions untuk bayangan & marker panah
    svgContent += `
        <defs>
            <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="2" stdDeviation="3" flood-opacity="0.1"/>
            </filter>
            <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="0" stdDeviation="5" flood-color="#EE2E24" flood-opacity="0.5"/>
            </filter>
            <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
                <polygon points="0 0, 10 3.5, 0 7" fill="#9CA3AF" />
            </marker>
            <marker id="arrowhead-red" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
                <polygon points="0 0, 10 3.5, 0 7" fill="#EE2E24" />
            </marker>
        </defs>
    `;

    // Map untuk menampung koneksi antar node
    const nodes = {};
    const edges = [];

    // Baca data dari display_ring
    displayData.forEach(row => {
        const sourceDesc = row['LINK_FROM_FUNCTIONAL_LOCATION_DESC'];
        const targetDesc = row['LINK_TO_FUNCTIONAL_LOCATION_DESC'];
        const cableId = row['LINK_DESCRIPTION'];

        if (sourceDesc && targetDesc) {
            if (!nodes[sourceDesc]) nodes[sourceDesc] = { id: sourceDesc, type: 'node', label: sourceDesc };
            if (!nodes[targetDesc]) nodes[targetDesc] = { id: targetDesc, type: 'node', label: targetDesc };
            edges.push({ source: sourceDesc, target: targetDesc, cableId: cableId });
        }
    });

    // Menghitung core (PIDs) di dalam kabel dari sheet below_ring
    const cableCores = {};
    if (belowData) {
        belowData.forEach(row => {
            const strno = String(row.STRNO || "");
            const pltxt = String(row.PLTXT || "");
            
            if (strno.length >= 26 && pltxt && !pltxt.toUpperCase().includes("KABEL")) {
                const segId = strno.substring(0, 26);
                if (!cableCores[segId]) cableCores[segId] = [];
                cableCores[segId].push(pltxt);
            }
        });
    }

    // --- LOGIKA LAYOUTING DASAR ---
    const nodeKeys = Object.keys(nodes);
    let currentX = 100;
    const yCenter = 300;
    const xSpacing = 350; // Jarak antar Node

    // Mengatur Posisi X & Y
    nodeKeys.forEach((key, index) => {
        nodes[key].x = currentX;
        nodes[key].y = yCenter;
        currentX += xSpacing;
    });

    // Rendering Kabel (Edges)
    edges.forEach((edge) => {
        const source = nodes[edge.source];
        const target = nodes[edge.target];
        if (source && target) {
            const startX = source.x + 60;
            const startY = source.y;
            const endX = target.x - 60;
            const endY = target.y;

            // Garis Kabel Utama
            svgContent += `<line x1="${startX}" y1="${startY}" x2="${endX}" y2="${endY}" stroke="#cbd5e1" stroke-width="4" marker-end="url(#arrowhead)"/>`;
            
            // Label Nama Kabel
            const midX = (startX + endX) / 2;
            svgContent += `
                <rect x="${midX - 70}" y="${startY - 40}" width="140" height="20" class="cable-box" filter="url(#shadow)"/>
                <text x="${midX}" y="${startY - 26}" font-size="10" font-weight="600" text-anchor="middle" fill="#64748b" font-family="monospace">${edge.cableId || 'Unknown Cable'}</text>
            `;

            // Render Core PIDs di dalam Kabel
            if (edge.cableId && cableCores[edge.cableId]) {
                const cores = cableCores[edge.cableId];
                let coreY = startY + 15;
                
                cores.forEach((pid, idx) => {
                    const isTarget = targetPid && pid.toUpperCase().includes(targetPid.toUpperCase());
                    const rectClass = isTarget ? 'pid-box highlight-pid-box' : 'pid-box';
                    const textClass = isTarget ? 'highlight-pid-text' : '';
                    const fSize = isTarget ? '11' : '10';
                    const fWeight = isTarget ? '800' : '600';
                    const fillCol = isTarget ? '#EE2E24' : '#475569';
                    const filt = isTarget ? 'filter="url(#glow)"' : 'filter="url(#shadow)"';
                    
                    svgContent += `
                        <rect x="${midX - 80}" y="${coreY}" width="160" height="22" class="${rectClass}" ${filt}/>
                        <text x="${midX}" y="${coreY + 15}" font-size="${fSize}" font-weight="${fWeight}" class="${textClass}" text-anchor="middle" fill="${fillCol}">${pid}</text>
                    `;
                    coreY += 28; // Spasi antar Core
                });
            }
        }
    });

    // Rendering Node (Lokasi Floc)
    nodeKeys.forEach(key => {
        const node = nodes[key];
        svgContent += `
            <circle cx="${node.x}" cy="${node.y}" r="35" fill="#f8fafc" stroke="#3b82f6" stroke-width="4" filter="url(#shadow)"/>
            <circle cx="${node.x}" cy="${node.y}" r="15" fill="#eff6ff"/>
            <text x="${node.x}" y="${node.y + 55}" font-size="12" font-weight="bold" text-anchor="middle" fill="#1e293b" class="dark:fill-gray-200">${node.label}</text>
            <text x="${node.x}" y="${node.y + 70}" font-size="10" font-weight="normal" text-anchor="middle" fill="#64748b" class="dark:fill-gray-400">FLOC</text>
        `;
    });

    svgContent += `</svg>`;
    
    // Tambahkan style class spesifik ke kontainer
    scaleContainer.innerHTML = svgContent;
    scaleContainer.classList.add('fade-in');
}
