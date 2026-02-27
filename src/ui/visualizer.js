/**
 * src/ui/visualizer.js
 * Menangani logika interaksi mouse (pan & zoom) dan pembuatan SVG Topology.
 */

let currentScale = 1;
let isDragging = false;
let startX, startY, scrollLeft, scrollTop;

// Diekspor karena dipanggil di DOMContentLoaded (main.js)
export function initVisualizerControls() {
    const container = document.getElementById('viz-scroll-container');
    
    // Interaksi Zoom via Tombol
    document.getElementById('btnZoomIn')?.addEventListener('click', () => changeZoom(0.2));
    document.getElementById('btnZoomOut')?.addEventListener('click', () => changeZoom(-0.2));
    document.getElementById('btnZoomReset')?.addEventListener('click', () => {
        currentScale = 1;
        const sc = document.getElementById('viz-scale-container');
        if(sc) sc.style.transform = `scale(1)`;
    });

    // Mouse Drag untuk Panning Topology
    if (container) {
        container.addEventListener('mousedown', (e) => {
            // Mencegah drag layar jika user sedang mengklik area yang bisa diedit (tabel)
            if(e.target.isContentEditable) return;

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
}

// Diekspor karena dipanggil oleh keyboard shortcut w,a,s,d di main.js
export function panViz(dx, dy) {
    const container = document.getElementById('viz-scroll-container');
    if (container) {
        container.scrollLeft += dx;
        container.scrollTop += dy;
    }
}

// Diekspor karena dipanggil oleh keyboard shortcut + dan - di main.js
export function changeZoom(delta) {
    currentScale = Math.max(0.2, Math.min(currentScale + delta, 3));
    const container = document.getElementById('viz-scale-container');
    if (container) {
        container.style.transform = `scale(${currentScale})`;
    }
}

// Logika Render Topology (Tetap utuh)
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
    nodeKeys.forEach((key) => {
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
                
                cores.forEach((pid) => {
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
    
    scaleContainer.innerHTML = svgContent;
    scaleContainer.classList.add('fade-in');
}
