// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// コードの言語と色分け(Issue #163)。
// 字句の分け方はこの1か所(エディタと保存HTMLが同じ codeTokens を使う。P7)。外のライブラリは入れない(P24)。id は保存する値なので変えないこと。
// 色は中身(text)の素の文字から毎回作る(保存形式に色を持たない)。
// escapeHtml は逃がし方を2つ持たないため、document-format.js から受け取る。形(普通のスクリプトが window に載せる)の理由は HANDOVER §4.51。
window.CodeHighlight = (() => {
  function create({ escapeHtml }) {
    const CODE_LANGUAGES = [
      { id: "bash", label: "Bash / Shell", aliases: ["sh", "shell", "zsh", "console", "shellscript", "shell script"] },
      { id: "c", label: "C", aliases: ["h"] },
      { id: "cpp", label: "C++", aliases: ["c++", "cc", "cxx", "hpp", "h++"] },
      { id: "csharp", label: "C#", aliases: ["c#", "cs"] },
      { id: "css", label: "CSS", aliases: ["scss", "less", "sass"] },
      { id: "go", label: "Go", aliases: ["golang"] },
      { id: "html", label: "HTML", aliases: ["htm", "xhtml"] },
      { id: "java", label: "Java", aliases: [] },
      { id: "javascript", label: "JavaScript", aliases: ["js", "jsx", "mjs", "cjs", "node"] },
      { id: "json", label: "JSON", aliases: ["jsonc", "json5"] },
      { id: "markdown", label: "Markdown", aliases: ["md"] },
      { id: "python", label: "Python", aliases: ["py", "python3"] },
      { id: "rust", label: "Rust", aliases: ["rs"] },
      { id: "sql", label: "SQL", aliases: ["mysql", "postgresql", "postgres", "sqlite", "plsql", "tsql"] },
      { id: "typescript", label: "TypeScript", aliases: ["ts", "tsx"] },
      { id: "xml", label: "XML", aliases: ["svg", "xsl", "xslt", "plist"] },
      { id: "yaml", label: "YAML", aliases: ["yml"] },
    ];
    const CODE_LANGUAGE_IDS = new Set(CODE_LANGUAGES.map((item) => item.id));
    const CODE_PLAIN_LABEL = "Plain text";
    const codeLanguageNames = new Map();
    CODE_LANGUAGES.forEach((item) => [item.id, item.label, ...item.aliases].forEach((name) => codeLanguageNames.set(name.toLowerCase(), item.id)));
    function codeLanguageId(value) {
      if (typeof value !== "string") return "";
      return codeLanguageNames.get(value.trim().toLowerCase().replace(/^(?:language|lang)-/, "")) || "";
    }
    function codeLanguageOf(block) {
      return block?.type === "code" && CODE_LANGUAGE_IDS.has(block.language) ? block.language : "";
    }
    function codeLanguageLabel(id) {
      return CODE_LANGUAGES.find((item) => item.id === id)?.label || CODE_PLAIN_LABEL;
    }

    const CODE_TOKEN_KINDS = ["keyword", "string", "comment", "number", "function", "tag", "attr", "meta", "variable", "heading"];
    // これより長いコードは色を付けない(打鍵のたびに全体を数え直すため。素の文字のままで編集はできる)。
    const CODE_HIGHLIGHT_MAX_LENGTH = 300000;

    const codeWords = (list) => new Set(list.split(" "));
    const CODE_RE = {
      blockComment: /\/\*[\s\S]*?(?:\*\/|$)/y,
      lineComment: /\/\/.*/y,
      dq: /"(?:\\[\s\S]|[^"\\\n])*"?/y,
      sq: /'(?:\\[\s\S]|[^'\\\n])*'?/y,
      backtick: /`(?:\\[\s\S]|[^`\\])*`?/y,
      number: /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*(?:\.(?!\.)[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?)[A-Za-z]*/y,
      space: /\s+/y,
    };
    function codeFollowedBy(re, text, at) {
      re.lastIndex = at;
      return re.test(text);
    }
    function codeAtLineStart(text, at) {
      for (let k = at - 1; k >= 0; k -= 1) {
        const ch = text[k];
        if (ch === "\n") return true;
        if (ch !== " " && ch !== "\t") return false;
      }
      return true;
    }
    function pushCodeToken(out, start, end, kind) {
      const last = out.length - 3;
      if (last >= 0 && out[last + 1] === start && out[last + 2] === kind) out[last + 1] = end;
      else out.push(start, end, kind);
    }
    function scanCode(text, rules, out, state = {}, from = 0, to = text.length) {
      let at = from;
      while (at < to) {
        let next = at + 1;
        for (const rule of rules) {
          const re = rule[0];
          re.lastIndex = at;
          const match = re.exec(text);
          if (!match || !match[0].length) continue;
          const kind = typeof rule[1] === "function" ? rule[1](match, at, text, state) : rule[1];
          if (kind === false) continue;
          const end = Math.min(to, at + match[0].length);
          if (kind) pushCodeToken(out, at, end, kind);
          next = end;
          break;
        }
        at = next;
      }
    }
    function codeWordRule(keywords, constants, { ignoreCase = false, macro = false, pattern = /[A-Za-z_$][\w$]*/y } = {}) {
      return [pattern, (match, at, text) => {
        const word = ignoreCase ? match[0].toLowerCase() : match[0];
        if (keywords.has(word)) return "keyword";
        if (constants.has(word)) return "number";
        const after = text.charCodeAt(at + match[0].length);
        if (after === 40) return "function";
        if (macro && after === 33 && text.charCodeAt(at + match[0].length + 1) !== 61) return "function";
        return null;
      }];
    }
    function cLikeRules({ keywords, constants, strings = [], singleQuote = true, preprocessor = false, annotations = false, macro = false }) {
      return [
        [CODE_RE.blockComment, "comment"],
        [CODE_RE.lineComment, "comment"],
        ...(preprocessor ? [[/#[ \t]*[A-Za-z]+[^\n]*/y, (match, at, text) => (codeAtLineStart(text, at) ? "meta" : false)]] : []),
        ...strings,
        [CODE_RE.dq, "string"],
        ...(singleQuote ? [[CODE_RE.sq, "string"]] : []),
        ...(annotations ? [[/@[A-Za-z_][\w.]*/y, "meta"]] : []),
        codeWordRule(keywords, constants, { macro }),
        [CODE_RE.number, "number"],
        [CODE_RE.space, null],
        [/[^\w\s$"'`\/#@.]+/y, null],
      ];
    }
    const C_KEYWORDS = "auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while _Bool bool size_t";
    const JS_KEYWORDS = "async await break case catch class const continue debugger default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while with yield";
    const CODE_RULES = {
      javascript: cLikeRules({ keywords: codeWords(JS_KEYWORDS), constants: codeWords("true false null undefined NaN Infinity"),
        strings: [[CODE_RE.backtick, "string"]], annotations: true }),
      typescript: cLikeRules({
        keywords: codeWords(JS_KEYWORDS + " abstract as declare enum implements interface keyof namespace private protected public readonly type infer is satisfies unique module override any boolean number string symbol unknown never object bigint"),
        constants: codeWords("true false null undefined NaN Infinity"), strings: [[CODE_RE.backtick, "string"]], annotations: true }),
      c: cLikeRules({ keywords: codeWords(C_KEYWORDS), constants: codeWords("NULL true false"), preprocessor: true }),
      cpp: cLikeRules({
        keywords: codeWords(C_KEYWORDS + " alignas alignof and asm catch class co_await co_return co_yield concept constexpr consteval constinit const_cast decltype delete dynamic_cast explicit export final friend mutable namespace new noexcept not operator or override private protected public reinterpret_cast requires static_assert static_cast template this thread_local throw try typeid typename using virtual wchar_t"),
        constants: codeWords("true false nullptr NULL"), preprocessor: true,
        strings: [[/R"([^()\\\s]{0,16})\([\s\S]*?(?:\)\1"|$)/y, "string"]] }),
      csharp: cLikeRules({
        keywords: codeWords("abstract as async await base bool break byte case catch char checked class const continue decimal default delegate do double dynamic else enum event explicit extern finally fixed float for foreach get goto if implicit in init int interface internal is lock long namespace new object operator out override params partial private protected public readonly record ref required return sbyte sealed set short sizeof stackalloc static string struct switch this throw try typeof uint ulong unchecked unsafe ushort using var virtual void volatile when where while yield"),
        constants: codeWords("true false null"), preprocessor: true,
        strings: [[/@\$?"(?:""|[^"])*"?/y, "string"], [/\$@?"(?:\\[\s\S]|[^"\\\n])*"?/y, "string"]] }),
      java: cLikeRules({
        keywords: codeWords("abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package permits private protected public record return sealed short static strictfp super switch synchronized this throw throws transient try var void volatile while yield"),
        constants: codeWords("true false null"), annotations: true, strings: [[/"""[\s\S]*?(?:"""|$)/y, "string"]] }),
      go: cLikeRules({
        keywords: codeWords("break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var any bool byte complex64 complex128 error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr"),
        constants: codeWords("true false nil iota"), strings: [[CODE_RE.backtick, "string"]] }),
      rust: cLikeRules({
        keywords: codeWords("as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait type unsafe use where while i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 bool char str String Vec Option Result Box"),
        constants: codeWords("true false None"), singleQuote: false, macro: true,
        strings: [
          [/b?r(#*)"[\s\S]*?(?:"\1|$)/y, "string"],
          [/b?"(?:\\[\s\S]|[^"\\])*"?/y, "string"],
          [/b?'(?:\\(?:x[\da-fA-F]{2}|u\{[\da-fA-F]{1,6}\}|.)|[^\\'\n])'/y, "string"],
          [/'[A-Za-z_]\w*/y, "meta"],
          [/#!?\[[^\]\n]*\]?/y, "meta"],
        ] }),
      python: [
        [/#.*/y, "comment"],
        [/(?:[rRbBuUfF]{1,2})?(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?)/y, "string"],
        [/@[A-Za-z_][\w.]*/y, "meta"],
        codeWordRule(codeWords("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case"),
          codeWords("True False None"), { pattern: /[A-Za-z_]\w*/y }),
        [CODE_RE.number, "number"],
        [CODE_RE.space, null],
        [/[^\w\s"'#@.]+/y, null],
      ],
      json: [
        [CODE_RE.lineComment, "comment"],
        [CODE_RE.blockComment, "comment"],
        [CODE_RE.dq, (match, at, text) => (codeFollowedBy(/\s*:/y, text, at + match[0].length) ? "attr" : "string")],
        [/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y, "number"],
        [/[A-Za-z_]\w*/y, (match) => (match[0] === "true" || match[0] === "false" || match[0] === "null" ? "number" : null)],
        [CODE_RE.space, null],
        [/[^\s"\/\w-]+/y, null],
      ],
      yaml: [
        [/(?<!\S)#.*/y, "comment"],
        [/^(?:---|\.\.\.)(?=\s|$)/my, "meta"],
        [CODE_RE.dq, (match, at, text) => (codeFollowedBy(/[ \t]*:(?=\s|$)/my, text, at + match[0].length) ? "attr" : "string")],
        [/'(?:''|[^'\n])*'?/y, (match, at, text) => (codeFollowedBy(/[ \t]*:(?=\s|$)/my, text, at + match[0].length) ? "attr" : "string")],
        [/[^\s#'"{}\[\],&*!|>%@`-][^\n:#]{0,200}?(?=[ \t]*:(?:[ \t]|$))/my, "attr"],
        [/[&*][\w-]+/y, "variable"],
        [/!!?[\w\/.-]*/y, "meta"],
        [/[-+]?(?:\d[\d_]*(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?(?=[ \t]*(?:$|#|,|\]|\}))/my, "number"],
        [/~(?=[ \t]*(?:$|#|,|\]|\}))/my, "number"],
        [/[A-Za-z_][\w-]*/y, (match, at, text) => (["true", "false", "null", "yes", "no", "on", "off"].includes(match[0].toLowerCase())
          && codeFollowedBy(/[ \t]*(?:$|#|,|\]|\})/my, text, at + match[0].length) ? "number" : null)],
        [CODE_RE.space, null],
        [/[^\s#"'&*!\w~.+-]+/y, null],
      ],
      css: [
        [CODE_RE.blockComment, "comment"],
        [CODE_RE.dq, "string"],
        [CODE_RE.sq, "string"],
        [/@[\w-]+/y, (match, at, text, state) => { state.prelude = true; return "keyword"; }],
        [/[{};]/y, (match, at, text, state) => { state.value = false; state.prelude = false; return null; }],
        [/!\s*important\b/yi, "keyword"],
        [/-{0,2}[A-Za-z_][\w-]*(?=\s*:)/y, (match, at, text, state) => {
          if (state.value) return false;
          if (state.prelude) return "attr";
          if (!codeFollowedBy(/\s*:[^;{}]{0,500}(?:[;}]|$)/y, text, at + match[0].length)) return false;
          state.value = true;
          return "attr";
        }],
        [/::?[A-Za-z-][\w-]*/y, (match, at, text, state) => (state.value || state.prelude ? false : "meta")],
        [/-?[A-Za-z_][\w-]*(?=\()/y, "function"],
        [/#[\w-]+/y, (match, at, text, state) => (state.value ? (/^#[\da-fA-F]{3,8}$/.test(match[0]) ? "number" : null) : "tag")],
        [/(?:\d+\.?\d*|\.\d+)(?:%|[A-Za-z]+)?/y, "number"],
        [/\.[A-Za-z_-][\w-]*/y, (match, at, text, state) => (state.value || state.prelude ? null : "tag")],
        [/-{0,2}[A-Za-z_][\w-]*/y, (match, at, text, state) => (state.value || state.prelude ? null : "tag")],
        [CODE_RE.space, null],
        [/[^\s\w"'@{};!:#.\/-]+/y, null],
      ],
      sql: [
        [/--.*/y, "comment"],
        [CODE_RE.blockComment, "comment"],
        [/'(?:''|[^'])*'?/y, "string"],
        [/"(?:""|[^"\n])*"?|`[^`\n]*`?/y, "attr"],
        [/[@:$][A-Za-z_]\w*/y, (match, at, text) => (text[at - 1] === ":" ? false : "variable")],
        codeWordRule(codeWords("add all alter and any as asc begin between by case cast check column commit constraint create cross database default delete desc distinct drop else end except exists foreign from full function group having if in index inner insert intersect into is join key left like limit merge not null offset on or order outer over partition primary procedure references replace returning right rollback select set table then to transaction trigger truncate union unique update using values view when where with int integer bigint smallint decimal numeric float real double varchar char text date time timestamp boolean serial"),
          codeWords("true false"), { ignoreCase: true, pattern: /[A-Za-z_]\w*/y }),
        [CODE_RE.number, "number"],
        [CODE_RE.space, null],
        [/[^\s\w'"`@:$\/-]+/y, null],
      ],
      bash: [
        [/#!.*/y, (match, at) => (at === 0 ? "meta" : false)],
        [/\\[\s\S]/y, null],
        [/(?<![^\s;&|(){}])#.*/y, "comment"],
        [/"(?:\\[\s\S]|[^"\\])*"?/y, "string"],
        [/\$'(?:\\[\s\S]|[^'\\])*'?/y, "string"],
        [/'[^']*'?/y, "string"],
        [/\$(?:\{[^}\n]*\}?|[A-Za-z_]\w*|[0-9#?@*$!-])/y, "variable"],
        [/[A-Za-z_]\w*(?==)/y, "variable"],
        [/[A-Za-z_][\w-]*/y, (match) => {
          if (BASH_KEYWORDS.has(match[0])) return "keyword";
          return BASH_BUILTINS.has(match[0]) ? "function" : null;
        }],
        [/\d+\b/y, "number"],
        [CODE_RE.space, null],
        [/[^\s\w"'$#\\]+/y, null],
      ],
      markdown: [
        [/^[ \t]*(`{3,}|~{3,})[\s\S]*?(?:^[ \t]*\1[ \t]*$|(?![\s\S]))/my, "string"],
        [/^#{1,6}(?=[ \t]|$).*/my, "heading"],
        [/^[ \t]*>.*/my, "comment"],
        [/^[ \t]*(?:[-*_][ \t]*){3,}$/my, "meta"],
        [/^[ \t]*(?:[-*+]|\d{1,9}[.)])(?=[ \t])/my, "keyword"],
        [/<!--[\s\S]*?(?:-->|$)/y, "comment"],
        [/`[^`\n]*`/y, "string"],
        [/\*\*[^*\n]+\*\*|__[^_\n]+__/y, "variable"],
        [/\*[^*\s][^*\n]*\*|(?<!\w)_[^_\s][^_\n]*_(?!\w)/y, "variable"],
        [/!?\[[^\]\n]*\]\([^)\n]*\)/y, "attr"],
        [/<\/?[A-Za-z][^>\n]*>/y, "tag"],
        [/\n|[ \t]+/y, null],
        [/[^\s`*_\[!<#>~\d+=|-]+/y, null],
      ],
    };
    const BASH_KEYWORDS = codeWords("if then else elif fi for while until do done case esac in function select time return exit export local readonly declare unset shift source alias break continue eval exec set trap");
    const BASH_BUILTINS = codeWords("echo printf read cd pwd test");

    function scanMarkup(text, out, html) {
      const lower = html ? text.toLowerCase() : "";
      const tagOpen = /<\/?([A-Za-z][\w:.-]*)/y;
      const attrName = /[^\s"'>\/=]+/y;
      const attrValue = /"[^"]*"?|'[^']*'?|[^\s>"']+/y;
      const entity = /&(?:#\d+|#[xX][\da-fA-F]+|[A-Za-z][\w]*);/y;
      const len = text.length;
      const skipTo = (from, marker) => {
        const found = text.indexOf(marker, from);
        return found < 0 ? len : found + marker.length;
      };
      let at = 0;
      while (at < len) {
        const lt = text.indexOf("<", at);
        const amp = text.indexOf("&", at);
        const next = Math.min(lt < 0 ? len : lt, amp < 0 ? len : amp);
        if (next > at) {
          at = next;
          continue;
        }
        if (text[at] === "&") {
          entity.lastIndex = at;
          const match = entity.exec(text);
          if (match) pushCodeToken(out, at, at + match[0].length, "meta");
          at += match ? match[0].length : 1;
          continue;
        }
        if (text.startsWith("<!--", at)) {
          const end = skipTo(at + 4, "-->");
          pushCodeToken(out, at, end, "comment");
          at = end;
          continue;
        }
        if (text.startsWith("<![CDATA[", at)) {
          const end = skipTo(at + 9, "]]>");
          pushCodeToken(out, at, end, "string");
          at = end;
          continue;
        }
        if (text.startsWith("<!", at) || text.startsWith("<?", at)) {
          const end = skipTo(at + 2, text[at + 1] === "?" ? "?>" : ">");
          pushCodeToken(out, at, end, "meta");
          at = end;
          continue;
        }
        tagOpen.lastIndex = at;
        const open = tagOpen.exec(text);
        if (!open) {
          at += 1;
          continue;
        }
        pushCodeToken(out, at, at + open[0].length, "tag");
        const name = open[1].toLowerCase();
        const closing = open[0][1] === "/";
        at += open[0].length;
        while (at < len) {
          const ch = text[at];
          if (ch === ">" || (ch === "/" && text[at + 1] === ">")) {
            const end = at + (ch === ">" ? 1 : 2);
            pushCodeToken(out, at, end, "tag");
            at = end;
            break;
          }
          if (ch === "<") break;
          if (/\s/.test(ch)) {
            at += 1;
            continue;
          }
          if (ch === "=") {
            at += 1;
            while (at < len && /[ \t]/.test(text[at])) at += 1;
            attrValue.lastIndex = at;
            const value = attrValue.exec(text);
            if (value) {
              pushCodeToken(out, at, at + value[0].length, "string");
              at += value[0].length;
            }
            continue;
          }
          attrName.lastIndex = at;
          const attr = attrName.exec(text);
          if (attr) {
            pushCodeToken(out, at, at + attr[0].length, "attr");
            at += attr[0].length;
          } else {
            at += 1;
          }
        }
        if (html && !closing && (name === "script" || name === "style")) {
          const close = lower.indexOf("</" + name, at);
          const end = close < 0 ? len : close;
          scanCode(text, name === "script" ? CODE_RULES.javascript : CODE_RULES.css, out, {}, at, end);
          at = end;
        }
      }
    }

    function codeTokens(text, language) {
      const source = typeof text === "string" ? text : "";
      const out = [];
      if (!source || source.length > CODE_HIGHLIGHT_MAX_LENGTH || !CODE_LANGUAGE_IDS.has(language)) return out;
      if (language === "html" || language === "xml") scanMarkup(source, out, language === "html");
      else scanCode(source, CODE_RULES[language], out, {});
      return out;
    }

    function highlightedCodeHtml(text, language) {
      const source = typeof text === "string" ? text : String(text ?? "");
      const tokens = codeTokens(source, language);
      let html = "";
      let at = 0;
      for (let k = 0; k < tokens.length; k += 3) {
        if (tokens[k] > at) html += escapeHtml(source.slice(at, tokens[k]));
        html += '<span class="tok-' + tokens[k + 2] + '">' + escapeHtml(source.slice(tokens[k], tokens[k + 1])) + "</span>";
        at = tokens[k + 1];
      }
      return html + escapeHtml(source.slice(at));
    }

    return { CODE_LANGUAGES, CODE_LANGUAGE_IDS, CODE_PLAIN_LABEL, codeLanguageId, codeLanguageOf, codeLanguageLabel, CODE_TOKEN_KINDS, codeTokens, highlightedCodeHtml };
  }

  return { create };
})();
