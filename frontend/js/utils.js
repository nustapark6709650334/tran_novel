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
        inner.length >= 15 ||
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
