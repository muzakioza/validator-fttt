/**
 * Utilities untuk membaca dan memperbaiki urutan display_ring secara deterministik.
 * Prinsipnya konservatif: hanya auto-fix jika semua row bisa disusun menjadi
 * satu chain linear yang tidak ambigu.
 */

export function normalizeDisplayRingValue(value) {
    return String(value || "").trim().replace(/\s+/g, " ").toUpperCase();
}

function normalizeNodeType(value) {
    return normalizeDisplayRingValue(value);
}

function isClosureType(value) {
    return normalizeNodeType(value).includes("CLOSURE");
}

function isPrimaryEndpointType(value) {
    const nodeType = normalizeNodeType(value);
    return ["OTB", "ODC", "ODP"].some(token => nodeType.includes(token));
}

function collectIssueRules(issueHints) {
    return new Set((issueHints || []).map(issue => String(issue?.Rule || "").trim().toUpperCase()).filter(Boolean));
}

function getRowKey(row, primaryKey, fallbackKey) {
    const primary = normalizeDisplayRingValue(row?.[primaryKey]);
    if (primary) return { key: primary, mode: primaryKey };

    const fallback = normalizeDisplayRingValue(row?.[fallbackKey]);
    if (fallback) return { key: fallback, mode: fallbackKey };

    return { key: "", mode: "" };
}

export function getDisplayRingTransitionKeys(prevRow, currRow) {
    const prevToFloc = normalizeDisplayRingValue(prevRow?.LINK_TO_FLOC);
    const currFromFloc = normalizeDisplayRingValue(currRow?.LINK_FRM_FLOC);

    if (prevToFloc && currFromFloc) {
        return {
            left: prevToFloc,
            right: currFromFloc,
            mode: "FLOC"
        };
    }

    return {
        left: normalizeDisplayRingValue(prevRow?.LINK_TO_FUNCTIONAL_LOCATION_DESC),
        right: normalizeDisplayRingValue(currRow?.LINK_FROM_FUNCTIONAL_LOCATION_DESC),
        mode: "DESC"
    };
}

function validateOrderedRows(orderedRows, issueHints) {
    if (!orderedRows.length) {
        return { ok: false, reason: "Auto-fix gagal karena hasil urutan kosong." };
    }

    const firstFromType = normalizeNodeType(orderedRows[0]?.FROM_OBJECT_NODE_TYPE);
    const lastToType = normalizeNodeType(orderedRows[orderedRows.length - 1]?.TO_OBJECT_NODE_TYPE);
    const issueRules = collectIssueRules(issueHints);

    const hasAnyPrimaryEndpoint = orderedRows.some(row =>
        isPrimaryEndpointType(row?.FROM_OBJECT_NODE_TYPE) || isPrimaryEndpointType(row?.TO_OBJECT_NODE_TYPE)
    );

    if (isClosureType(firstFromType) && isClosureType(lastToType)) {
        return {
            ok: false,
            reason: "Auto-fix dihentikan karena hasil akhir masih menempatkan CLOSURE di NE dan FE."
        };
    }

    if (issueRules.has("R22_NODE_TYPE") || issueRules.has("R22_NODE_TYPE_CHAIN")) {
        if (isClosureType(firstFromType) && hasAnyPrimaryEndpoint) {
            return {
                ok: false,
                reason: "Auto-fix dihentikan karena petunjuk log R22 meminta endpoint utama, tetapi NE masih CLOSURE."
            };
        }

        if (isClosureType(lastToType) && hasAnyPrimaryEndpoint) {
            return {
                ok: false,
                reason: "Auto-fix dihentikan karena petunjuk log R22 meminta endpoint utama, tetapi FE masih CLOSURE."
            };
        }
    }

    return {
        ok: true,
        note: hasAnyPrimaryEndpoint ? "Endpoint utama terdeteksi." : "Tidak ada endpoint utama yang bisa dipakai sebagai jangkar."
    };
}

export function buildDisplayRingAutoOrder(displayData, options = {}) {
    if (!Array.isArray(displayData) || displayData.length < 2) {
        return {
            ok: false,
            reason: "Display ring minimal harus memiliki 2 baris untuk disusun ulang."
        };
    }

    const rows = displayData.map((row, index) => {
        const from = getRowKey(row, "LINK_FRM_FLOC", "LINK_FROM_FUNCTIONAL_LOCATION_DESC");
        const to = getRowKey(row, "LINK_TO_FLOC", "LINK_TO_FUNCTIONAL_LOCATION_DESC");

        return {
            index,
            row,
            fromKey: from.key,
            toKey: to.key,
            keyMode: from.mode === "LINK_FRM_FLOC" && to.mode === "LINK_TO_FLOC" ? "FLOC" : "DESC"
        };
    });

    const rowsWithMissingKeys = rows.filter(item => !item.fromKey || !item.toKey);
    if (rowsWithMissingKeys.length > 0) {
        return {
            ok: false,
            reason: `Ada ${rowsWithMissingKeys.length} baris display_ring yang tidak punya titik FROM/TO lengkap.`
        };
    }

    const fromMap = new Map();
    const incomingCount = new Array(rows.length).fill(0);
    const nextIndex = new Array(rows.length).fill(-1);

    for (const item of rows) {
        if (fromMap.has(item.fromKey)) {
            return {
                ok: false,
                reason: `Auto-fix dihentikan karena titik FROM '${item.fromKey}' dipakai lebih dari satu baris.`
            };
        }
        fromMap.set(item.fromKey, item.index);
    }

    for (const item of rows) {
        if (!fromMap.has(item.toKey)) continue;

        const candidateNext = fromMap.get(item.toKey);
        if (candidateNext === item.index) {
            return {
                ok: false,
                reason: `Auto-fix dihentikan karena terdeteksi self-loop pada '${item.toKey}'.`
            };
        }

        if (nextIndex[item.index] !== -1) {
            return {
                ok: false,
                reason: `Auto-fix dihentikan karena row '${item.row.LINK_DESCRIPTION || item.index + 1}' punya lebih dari satu kelanjutan chain.`
            };
        }

        nextIndex[item.index] = candidateNext;
        incomingCount[candidateNext] += 1;

        if (incomingCount[candidateNext] > 1) {
            return {
                ok: false,
                reason: `Auto-fix dihentikan karena ada lebih dari satu row yang menuju titik '${rows[candidateNext].fromKey}'.`
            };
        }
    }

    const startCandidates = rows.filter(item => incomingCount[item.index] === 0);
    if (startCandidates.length !== 1) {
        return {
            ok: false,
            reason: `Auto-fix membutuhkan tepat 1 titik awal, tetapi ditemukan ${startCandidates.length}.`
        };
    }

    const visited = new Set();
    const orderedRows = [];
    let cursor = startCandidates[0].index;

    while (cursor !== -1) {
        if (visited.has(cursor)) {
            return {
                ok: false,
                reason: "Auto-fix dihentikan karena chain membentuk siklus."
            };
        }

        visited.add(cursor);
        orderedRows.push(rows[cursor].row);
        cursor = nextIndex[cursor];
    }

    if (orderedRows.length !== rows.length) {
        return {
            ok: false,
            reason: `Auto-fix dihentikan karena chain hanya mencakup ${orderedRows.length}/${rows.length} baris.`
        };
    }

    const changed = orderedRows.some((row, index) => row !== displayData[index]);
    const usedMode = rows.every(item => item.keyMode === "FLOC") ? "FLOC" : "DESC";
    const validation = validateOrderedRows(orderedRows, options.issueHints);

    if (!validation.ok) {
        return validation;
    }

    return {
        ok: true,
        changed,
        orderedRows,
        mode: usedMode,
        note: validation.note || ""
    };
}
