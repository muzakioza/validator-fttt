/**
 * Utilities untuk menyusun ulang blok segmen below_ring berdasarkan konektivitas R19.
 * Prinsipnya konservatif: hanya auto-fix jika urutan segmen dapat dibentuk menjadi
 * satu rantai linear yang tidak ambigu.
 */

function normalizeValue(value) {
    return String(value || "").trim().replace(/\s+/g, " ").toUpperCase();
}

function parseSegmentEndpoints(row) {
    const pltxt = normalizeValue(row?.PLTXT);
    if (!pltxt) {
        return { start: "", end: "", raw: pltxt };
    }

    const parts = pltxt.split('-').map(part => part.trim()).filter(Boolean);
    if (parts.length === 0) {
        return { start: "", end: "", raw: pltxt };
    }

    return {
        start: parts[0],
        end: parts[parts.length - 1],
        raw: pltxt
    };
}

function collectSegmentBlocks(belowData) {
    const blocks = [];
    let currentBlock = null;

    belowData.forEach((row, index) => {
        const strno = String(row?.STRNO || "").trim();
        const isSegment = strno.length === 21;

        if (isSegment) {
            if (currentBlock) {
                blocks.push(currentBlock);
            }

            const endpoints = parseSegmentEndpoints(row);
            currentBlock = {
                index: blocks.length,
                startIndex: index,
                rows: [row],
                segmentRow: row,
                segmentStrno: strno,
                startNode: endpoints.start,
                endNode: endpoints.end,
                rawLabel: endpoints.raw
            };
            return;
        }

        if (currentBlock) {
            currentBlock.rows.push(row);
        }
    });

    if (currentBlock) {
        blocks.push(currentBlock);
    }

    return blocks;
}

function buildOrderedBlocks(blocks) {
    const startMap = new Map();
    const incomingCount = new Array(blocks.length).fill(0);
    const nextIndex = new Array(blocks.length).fill(-1);

    for (const block of blocks) {
        if (!block.startNode || !block.endNode) {
            return {
                ok: false,
                reason: `Segmen '${block.segmentStrno}' tidak memiliki start/end point yang lengkap.`
            };
        }

        if (startMap.has(block.startNode)) {
            return {
                ok: false,
                reason: `Auto-fix R19 dihentikan karena titik awal '${block.startNode}' dipakai lebih dari satu segmen.`
            };
        }

        startMap.set(block.startNode, block.index);
    }

    for (const block of blocks) {
        if (!startMap.has(block.endNode)) continue;

        const candidateNext = startMap.get(block.endNode);
        if (candidateNext === block.index) {
            return {
                ok: false,
                reason: `Auto-fix R19 dihentikan karena segmen '${block.segmentStrno}' membentuk self-loop.`
            };
        }

        nextIndex[block.index] = candidateNext;
        incomingCount[candidateNext] += 1;

        if (incomingCount[candidateNext] > 1) {
            return {
                ok: false,
                reason: `Auto-fix R19 dihentikan karena lebih dari satu segmen menuju titik '${blocks[candidateNext].startNode}'.`
            };
        }
    }

    const startCandidates = blocks.filter(block => incomingCount[block.index] === 0);
    if (startCandidates.length !== 1) {
        return {
            ok: false,
            reason: `Auto-fix R19 membutuhkan tepat 1 titik awal, tetapi ditemukan ${startCandidates.length}.`
        };
    }

    const orderedBlocks = [];
    const visited = new Set();
    let cursor = startCandidates[0].index;

    while (cursor !== -1) {
        if (visited.has(cursor)) {
            return {
                ok: false,
                reason: "Auto-fix R19 dihentikan karena rantai segmen membentuk siklus."
            };
        }

        visited.add(cursor);
        orderedBlocks.push(blocks[cursor]);
        cursor = nextIndex[cursor];
    }

    if (orderedBlocks.length !== blocks.length) {
        return {
            ok: false,
            reason: `Auto-fix R19 dihentikan karena hanya ${orderedBlocks.length}/${blocks.length} blok segmen yang bisa dirangkai.`
        };
    }

    return {
        ok: true,
        orderedBlocks
    };
}

export function buildBelowRingAutoOrder(belowData) {
    if (!Array.isArray(belowData) || belowData.length === 0) {
        return { ok: false, reason: "Data below_ring kosong." };
    }

    const leadingRows = [];
    let firstSegmentIndex = belowData.findIndex(row => String(row?.STRNO || "").trim().length === 21);
    if (firstSegmentIndex === -1) {
        return { ok: false, reason: "Tidak ditemukan row segmen (STRNO 21) pada below_ring." };
    }

    if (firstSegmentIndex > 0) {
        leadingRows.push(...belowData.slice(0, firstSegmentIndex));
    }

    const segmentBlocks = collectSegmentBlocks(belowData.slice(firstSegmentIndex));
    if (segmentBlocks.length < 2) {
        return { ok: false, reason: "Minimal harus ada 2 segmen untuk auto-fix R19." };
    }

    const orderedResult = buildOrderedBlocks(segmentBlocks);
    if (!orderedResult.ok) {
        return orderedResult;
    }

    const orderedRows = [...leadingRows];
    orderedResult.orderedBlocks.forEach(block => orderedRows.push(...block.rows));

    const changed = orderedRows.some((row, index) => row !== belowData[index]);
    return {
        ok: true,
        changed,
        orderedRows
    };
}
