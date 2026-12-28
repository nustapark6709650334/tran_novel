export function esc(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function escapeRegExp(str) {
  return String(str ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Builds a single-pass regex + O(1) lookup Maps for entity tags.
 * Supports aliases (comma-separated), caseSensitive flag, and smart ASCII word boundaries
 * preventing short tags like "bro"/"art" from matching inside "Arthur"/"broken"
 * while preserving CJK/Japanese terms and symbol-prefixed terms (e.g. "-senpai").
 */
export function buildEntityMatcher(entities) {
  const candidates = [];
  for (const e of entities || []) {
    const primary = (e?.source || "").trim();
    if (primary) candidates.push({ entity: e, src: primary });
    const rawAliases = Array.isArray(e?.aliases)
      ? e.aliases
      : String(e?.aliases || "").split(",");
    for (const alias of rawAliases) {
      const clean = String(alias || "").trim();
      if (clean) candidates.push({ entity: e, src: clean });
    }
  }

  candidates.sort((a, b) => b.src.length - a.src.length);

  const exactMap = new Map();
  const lowerMap = new Map();
  const seenPattern = new Set();
  const patterns = [];

  for (const { entity, src } of candidates) {
    const lower = src.toLowerCase();
    if (entity.caseSensitive) {
      if (!exactMap.has(src)) exactMap.set(src, entity);
    } else if (!lowerMap.has(lower)) {
      lowerMap.set(lower, entity);
    }

    if (seenPattern.has(lower)) continue;
    seenPattern.add(lower);

    const escaped = escapeRegExp(src);
    const prefix = /^[A-Za-z0-9_]/.test(src) ? "(?<![A-Za-z0-9_])" : "";
    const suffix = /[A-Za-z0-9_]$/.test(src) ? "(?![A-Za-z0-9_])" : "";
    patterns.push(`${prefix}${escaped}${suffix}`);
  }

  if (patterns.length === 0) return null;

  const lookup = (token) => {
    if (!token) return null;
    return exactMap.get(token) || lowerMap.get(token.toLowerCase()) || null;
  };

  return {
    regex: new RegExp(`(${patterns.join("|")})`, "gi"),
    lookup,
  };
}

export function replaceEntitiesSinglePass(text, matcher) {
  if (!text || !matcher) return text || "";
  return text.replace(matcher.regex, (matched) => {
    const entry = matcher.lookup(matched);
    return entry?.target ?? matched;
  });
}

export function downloadTextFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Formats translated novel paragraphs into Thai web-novel / book reading blocks
 * by separating dialogue quotes from narrative prose cleanly.
 */
export function formatNovelForExport(
  text,
  {
    preset = "web_novel", // "web_novel" | "book" | "original"
    splitDialogue = true,
    splitAfterDialogue = false,
    skipShortQuotes = true,
  } = {}
) {
  const rawParas = String(text || "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (preset === "original" || !splitDialogue) {
    return { blocks: rawParas, plainText: rawParas.join("\n\n") };
  }

  const blocks = [];
  const quoteRe = /(["“「『][^"”」』]+["”」』])/g;

  for (const para of rawParas) {
    const tokens = para.split(quoteRe).filter((t) => t !== "");
    let buffer = "";

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const isQuote = /^["“「『]/.test(tok) && /["”」』]$/.test(tok);

      if (!isQuote) {
        buffer += tok;
        continue;
      }

      const inner = tok.slice(1, -1).trim();
      const looksLikeRealDialogue =
        !skipShortQuotes ||
        inner.length >= 10 ||
        /\s/.test(inner) ||
        /[?!…？！]|(ค่ะ|คะ|ครับ|นะ|ล่ะ|เถอะ|สิ)$/.test(inner);

      if (!looksLikeRealDialogue) {
        buffer += tok;
        continue;
      }

      if (buffer.trim()) {
        blocks.push(buffer.trim());
        buffer = "";
      }

      let dlgLine = tok.trim();
      const nextTok = tokens[i + 1];
      if (!splitAfterDialogue && nextTok && !/^["“「『]/.test(nextTok)) {
        const trimmedNext = nextTok.trim();
        if (trimmedNext && trimmedNext.length <= 55) {
          dlgLine = `${dlgLine} ${trimmedNext}`;
          i += 1;
        }
      }
      blocks.push(dlgLine);
    }

    if (buffer.trim()) {
      blocks.push(buffer.trim());
    }
  }

  return {
    blocks,
    plainText: blocks.join("\n\n"),
  };
}

/**
 * Parses a trait formula string (e.g. "+สุขุม +อบอุ่น -พูดหยาบ") or array of { sign, label }
 * into deduplicated normalized tokens. Legacy unsigned strings (e.g. "สุขุม อบอุ่น พึ่งพาได้")
 * are split into positive ("+") tokens for seamless backward compatibility.
 */
export function parseTraitTokens(raw) {
  if (!raw) return [];
  const rawTokens = [];

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item) continue;
      if (typeof item === "string") {
        rawTokens.push(...parseTraitTokens(item));
      } else {
        const label = String(item.label || "").trim().replace(/^[+-~]\s*/, "");
        if (!label) continue;
        const sign = item.sign === "~" ? "~" : item.sign === "-" ? "-" : "+";
        rawTokens.push({ sign, label });
      }
    }
  } else {
    const str = String(raw).trim();
    if (!str) return [];
    const hasSignedPrefix = /(?:^|[\s,])([+-~])\s*[^+-~\s,]/.test(str);
    if (hasSignedPrefix) {
      const parts = str
        .split(/,|\s+(?=[+-~][^+\-~\s,])/)
        .map((s) => s.trim())
        .filter(Boolean);
      parts.forEach((part, idx) => {
        if (part.startsWith("+")) {
          const label = part.slice(1).trim();
          if (label) rawTokens.push({ sign: "+", label });
        } else if (part.startsWith("-")) {
          const label = part.slice(1).trim();
          if (label) rawTokens.push({ sign: "-", label });
        } else if (part.startsWith("~")) {
          const label = part.slice(1).trim();
          if (label) rawTokens.push({ sign: "~", label });
        } else if (idx === 0 && /\s/.test(part)) {
          // Unsigned leading legacy words before a signed token, e.g. "สุขุม อบอุ่น -พูดหยาบ"
          for (const word of part.split(/\s+/).map((w) => w.trim()).filter(Boolean)) {
            rawTokens.push({ sign: "+", label: word });
          }
        } else {
          rawTokens.push({ sign: "+", label: part });
        }
      });
    } else {
      const parts = str
        .split(/[,/]+|\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const label of parts) {
        rawTokens.push({ sign: "+", label });
      }
    }
  }

  const dedup = new Map();
  for (const tok of rawTokens) {
    const key = tok.label.toLowerCase();
    if (dedup.has(key)) dedup.delete(key);
    dedup.set(key, tok);
  }
  return [...dedup.values()];
}

export function formatTraitTokens(tokens) {
  const normalized = parseTraitTokens(tokens);
  if (!normalized.length) return "";
  return normalized.map((t) => `${t.sign}${t.label}`).join(" ");
}

/**
 * Resolves a base trait formula with sequential delta formulas (e.g. from character milestones).
 * Rule: "-X" removes an existing "+X" into `removed`; if "+X" was not present, "-X" becomes an
 * active negative constraint in `negative`. "+X" always activates X and clears any prior "-X".
 * "~X" neutralizes X completely (removes from both positive and negative).
 */
export function resolveTraitFormula(baseRaw, deltaRaws = []) {
  const posMap = new Map();
  const negMap = new Map();
  const removedMap = new Map();

  for (const { sign, label } of parseTraitTokens(baseRaw)) {
    const key = label.toLowerCase();
    if (sign === "-") {
      posMap.delete(key);
      negMap.set(key, label);
    } else if (sign === "~") {
      posMap.delete(key);
      negMap.delete(key);
    } else {
      negMap.delete(key);
      posMap.set(key, label);
    }
  }

  for (const deltaRaw of deltaRaws || []) {
    for (const { sign, label } of parseTraitTokens(deltaRaw)) {
      const key = label.toLowerCase();
      if (sign === "+") {
        posMap.set(key, label);
        negMap.delete(key);
        removedMap.delete(key);
      } else if (sign === "~") {
        if (posMap.has(key) || negMap.has(key)) {
          posMap.delete(key);
          negMap.delete(key);
          removedMap.set(key, label);
        }
      } else {
        if (posMap.has(key)) {
          posMap.delete(key);
          removedMap.set(key, label);
        } else {
          negMap.set(key, label);
        }
      }
    }
  }

  const positive = [...posMap.values()];
  const negative = [...negMap.values()];
  const removed = [...removedMap.values()];
  const formatted = [
    ...positive.map((l) => `+${l}`),
    ...negative.map((l) => `-${l}`),
  ].join(" ");

  return { positive, negative, removed, formatted };
}

/**
 * Computes an order-independent signed delta between two trait formulas.
 * Uses "+X" (added positive), "-X" (removed positive / added negative), "~X" (cleared negative).
 */
export function computeTraitDelta(beforeRaw, afterRaw) {
  const before = resolveTraitFormula(beforeRaw);
  const after = resolveTraitFormula(afterRaw);
  const beforePos = new Map(before.positive.map((l) => [l.toLowerCase(), l]));
  const beforeNeg = new Map(before.negative.map((l) => [l.toLowerCase(), l]));
  const afterPos = new Map(after.positive.map((l) => [l.toLowerCase(), l]));
  const afterNeg = new Map(after.negative.map((l) => [l.toLowerCase(), l]));

  const deltaTokens = [];
  for (const [k, label] of afterPos) {
    if (!beforePos.has(k)) deltaTokens.push({ sign: "+", label });
  }
  for (const [k, label] of beforePos) {
    if (!afterPos.has(k) && !afterNeg.has(k)) deltaTokens.push({ sign: "-", label });
  }
  for (const [k, label] of afterNeg) {
    if (!beforeNeg.has(k)) deltaTokens.push({ sign: "-", label });
  }
  for (const [k, label] of beforeNeg) {
    if (!afterNeg.has(k) && !afterPos.has(k)) deltaTokens.push({ sign: "~", label });
  }

  const isSame =
    beforePos.size === afterPos.size &&
    beforeNeg.size === afterNeg.size &&
    [...beforePos.keys()].every((k) => afterPos.has(k)) &&
    [...beforeNeg.keys()].every((k) => afterNeg.has(k));

  return {
    isSame,
    deltaTokens,
    deltaFormatted: deltaTokens.map((t) => `${t.sign}${t.label}`).join(" "),
    beforeFormatted: before.formatted,
    afterFormatted: after.formatted,
  };
}
