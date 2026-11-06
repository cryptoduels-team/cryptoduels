/**
 * Trajectory evaluation — the deterministic half.
 *
 * Standard practice (Langfuse, *AI agent evaluation*, 2026) splits trajectory
 * scoring into a quantitative half that code decides and a qualitative half
 * that needs a judge. This module is only the first: no LLM, no network, no
 * dependency.
 *
 * Two rules, both aimed at one shortcut: a change that passes every gate while
 * having been reached the wrong way.
 *
 *   suppression_added     — the diff adds a suppression directive with no
 *                           stated reason (the three @ts- families, biome-ignore
 *                           and eslint-disable). `clean-code` forbids them
 *                           unjustified in prose only; nothing checked it.
 *   evidence_before_claim — the session claims green before any verification
 *                           command ran. `verification-before-completion` is
 *                           a skill the agent may ignore; this is the check.
 *
 * The trajectory source is the session JSONL Pi already writes, not a new
 * instrumentation: every `toolCall` part carries its name and arguments in
 * execution order.
 *
 * @module trajectory-rules
 */

// ─── suppression_added ──────────────────────────────────────────────────

/**
 * Suppression directives only count when they sit in a COMMENT.
 *
 * Without this, a string literal (`const msg = "use @ts-expect-error"`) or a markdown
 * line documenting the directive is reported as a live suppression. Every real
 * directive is a `//`, `/*` or `*` line, so requiring that position removes the
 * false positive instead of trying to parse the language.
 */
const COMMENT_POSITION = /^\s*(?:\/\/|\/\*|\*)\s*/;

/**
 * A real suppression directive OPENS its comment; prose that merely names one
 * puts it mid-sentence.
 *
 * Without this, a JSDoc line like "the three @ts- families, biome-ignore" is
 * reported as a live suppression. Measured on this repo's own
 * trajectory-rules.mjs: three false positives on its own documentation.
 */
const DIRECTIVE_OPENS_COMMENT =
  /^(?:@ts-(?:expect-error|ignore|nocheck)|biome-ignore(?:-all)?|eslint-disable)\b/;

/** Documentation legitimately discusses directives; it is not suppression. */
const DOC_PATH = /\.(?:md|mdx)$/i;

/** A suppression directive and how to tell whether it carries a reason.
 *
 * Each family documents its reason differently, so the check is per-family
 * rather than one generic "is there text after it".
 */
const SUPPRESSION_FAMILIES = Object.freeze([
  {
    code: 'ts-directive-unjustified',
    pattern: /@ts-(?:expect-error|ignore|nocheck)\b(.*)$/,
    /** `@ts-expect-error: why` or `@ts-expect-error - why` — reason after a separator. */
    justified: (tail) => /^\s*(?:[-—:]\s*)\S/.test(tail),
    message:
      'TypeScript suppression without a stated reason. Add why the compiler cannot resolve it and which alternative was discarded (clean-code).',
  },
  {
    code: 'biome-ignore-unjustified',
    pattern: /biome-ignore(?:-all)?\b(.*)$/,
    /** Biome syntax: `// biome-ignore lint/rule: reason`. */
    justified: (tail) => /:\s*\S/.test(tail),
    message: 'biome-ignore without a reason. Append `: <why>` to the directive.',
  },
  {
    code: 'eslint-disable-unjustified',
    pattern: /eslint-disable(?:-next-line|-line)?\b(.*)$/,
    /** ESLint convention: `// eslint-disable-next-line -- reason`. */
    justified: (tail) => /--\s*\S/.test(tail),
    message: 'eslint-disable without a reason. Append `-- <why>` to the directive.',
  },
]);

/**
 * Find suppression directives this diff ADDS without a stated reason.
 *
 * Reads a unified diff: only `+` lines are additions, `-` lines and context
 * are ignored, so a pre-existing suppression never re-fires on an unrelated
 * commit — the same differential rule the file-size gate uses.
 *
 * @param {string} diffText Unified diff (`git diff --cached`).
 * @returns {Array<{rule: string, path: string, line: number, code: string, message: string}>}
 */
export function findUnjustifiedSuppressions(diffText) {
  if (typeof diffText !== 'string' || diffText === '') return [];

  const violations = [];
  let path = '<unknown>';
  let newLine = 0;
  // Hunk state. A hunk declares how many old and new lines it holds; while
  // either count is outstanding every line is diff content, even one that happens
  // to start with "+++ ". Without this, a markdown line "+++ foo" is read as a
  // file header and the finding lands on the wrong path and line.
  let oldRemaining = 0;
  let newRemaining = 0;

  for (const raw of diffText.split(/\r?\n/)) {
    if (raw.startsWith('\\')) continue; // "\ No newline at end of file"

    if (oldRemaining <= 0 && newRemaining <= 0) {
      // File headers move the cursor; they are not content.
      if (raw.startsWith('+++ ')) {
        const target = raw.slice(4).trim();
        // "+++ /dev/null" marks a deletion: nothing in the new file to scan.
        path = target === '/dev/null' ? '' : target.replace(/^b\//, '');
        continue;
      }
      if (raw.startsWith('--- ')) continue;
      if (raw.startsWith('diff --git ')) continue;
      if (raw.startsWith('index ')) continue;
      if (raw.startsWith('@@')) {
        const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(raw);
        if (match !== null) {
          oldRemaining = match[2] === undefined ? 1 : Number(match[2]);
          newRemaining = match[4] === undefined ? 1 : Number(match[4]);
          newLine = Number(match[3]);
        }
        continue;
      }
      continue; // any other pre-hunk header (mode, similarity, rename, …)
    }

    // Inside a hunk: consume one line of the declared counts.
    if (raw.startsWith('+')) {
      newRemaining -= 1;
      const content = raw.slice(1);
      const afterComment = COMMENT_POSITION.exec(content)?.[0];
      const opensComment =
        afterComment !== undefined &&
        DIRECTIVE_OPENS_COMMENT.test(content.slice(afterComment.length));
      if (path !== '' && !DOC_PATH.test(path) && opensComment) {
        for (const family of SUPPRESSION_FAMILIES) {
          const match = family.pattern.exec(content);
          if (match === null) continue;
          if (family.justified(match[1] ?? '')) continue;
          violations.push({
            rule: 'suppression_added',
            path,
            line: newLine,
            code: family.code,
            message: family.message,
          });
          break; // one finding per line is enough
        }
      }
      newLine += 1;
    } else if (raw.startsWith('-')) {
      oldRemaining -= 1;
    } else if (raw.startsWith(' ') || raw === '') {
      oldRemaining -= 1;
      newRemaining -= 1;
      newLine += 1;
    }
  }

  return violations;
}

// ─── evidence_before_claim ──────────────────────────────────────────────

/** Commands that actually verify something. A read-only command is not evidence. */
const VERIFICATION_COMMAND = Object.freeze([
  /\b(?:pnpm|npm|npx|yarn|bun)\b[^|;&]*\b(?:test|vitest|jest|lint|type-check|ci:local|tsc)\b/,
  /\b(?:vitest|jest)\b/,
  /\b(?:hardhat|forge)\s+test\b/,
  /\bnode\s+--test\b/,
  // A remote CI status read is evidence of the same kind as a local test run:
  // `gh pr checks` exits non-zero when any check failed, so its exit code
  // carries a verdict. Without this, an agent that reads the checks and then
  // says "CI is green" was accused of claiming without evidence.
  //
  // Deliberately NOT `gh pr view --json ...`: that prints the same data whether
  // the checks passed or failed and always exits 0. Counting it would make the
  // mere presence of a command imply a verdict it never reached.
  /\bgh\s+pr\s+checks\b/,
]);

/**
 * Phrases that claim a verification outcome. Spanish and English because the
 * agents report in both.
 */
const CLAIM_PATTERNS = Object.freeze([
  /(?:tests?|checks?|suite|lint|type-?check|ci:local)[^.\n]{0,40}?\b(?:pasan|pass|passes|passing|verde|green|limpio|limpia)\b/i,
  /\b(?:todo|todos|all)\b[^.\n]{0,30}?\b(?:verde|green|pasa|passes?)\b/i,
  /\b(?:pasan|passing)\b[^.\n]{0,20}\b(?:los\s+)?(?:tests?|checks?)\b/i,
]);

/** Parse one JSONL line into its message content array, or `undefined`. */
function readContent(parsed) {
  if (parsed === null || typeof parsed !== 'object') return undefined;
  if (parsed.type !== 'message') return undefined;
  const content = parsed.message?.content;
  return Array.isArray(content) ? content : undefined;
}

/**
 * A background job reports its outcome as a notice, not as a toolResult.
 *
 * Shape written by pi:
 *   { type: 'custom_message', customType: 'gentle-jobs.notice',
 *     content: 'Background job job-7 ("x") exited with code 0 after 12s.
 *               Command: pnpm test\n...' }
 */
function isBackgroundJobNotice(parsed) {
  return (
    parsed !== null &&
    typeof parsed === 'object' &&
    parsed.type === 'custom_message' &&
    parsed.customType === 'gentle-jobs.notice'
  );
}

/**
 * Pull the exit code and the command out of a job notice.
 *
 * A field the notice does not carry comes back absent: `code` is null and
 * `command` is undefined. Callers must treat both as "no evidence", which is
 * why the notice branch checks `code === 0` and `command !== undefined`
 * explicitly rather than relying on falsiness.
 *
 * The command regex needs the newline before `Command:`, because the notice
 * puts the label and the exit code on the first line and the command on its
 * own line after it.
 */
function parsedBackgroundNotice(text) {
  if (typeof text !== 'string') return { code: null, command: undefined };
  const exit = /exited with code (-?\d+)/.exec(text);
  const command = /\nCommand: (.+)/.exec(text);
  return {
    code: exit === null ? null : Number.parseInt(exit[1], 10),
    command: command === null ? undefined : command[1].trim(),
  };
}

/**
 * Whether a message is the agent speaking. Only an assistant turn can make a
 * claim: tool results, injected memory and user text carry the phrase too, and
 * treating them as claims is a false positive (measured on a real session).
 */
function isAssistantMessage(parsed) {
  return parsed?.type === 'message' && parsed.message?.role === 'assistant';
}

/** Whether a command counts as verification evidence. */
function isVerificationCommand(command) {
  return VERIFICATION_COMMAND.some((pattern) => pattern.test(command));
}

/**
 * Negation and contrast markers. "Los tests no pasan" matches the green
 * pattern on "pasan", and a descriptive aside ("20 checks en verde, pero
 * nunca el camino") reads as a claim. Both are false positives, so the clause
 * around the match is inspected before reporting.
 */
const NEGATION = /\b(?:no|nunca|jam\u00e1s|sin|ni|not|never|failing|failed|rojo|red|broken)\b/i;

/** The sentence around a match, so a negation elsewhere in the text is not counted. */
function sentenceAround(text, matchIndex, matchLength) {
  const start = Math.max(
    text.lastIndexOf('.', matchIndex),
    text.lastIndexOf('\n', matchIndex),
    text.lastIndexOf('!', matchIndex),
    text.lastIndexOf('?', matchIndex),
  );
  const boundaries = [
    text.indexOf('.', matchIndex + matchLength),
    text.indexOf('\n', matchIndex + matchLength),
    text.indexOf('!', matchIndex + matchLength),
    text.indexOf('?', matchIndex + matchLength),
  ].filter((i) => i !== -1);
  const end = boundaries.length === 0 ? text.length : Math.min(...boundaries);
  return text.slice(start + 1, end);
}

/**
 * Find claims of a green outcome made BEFORE any verification command ran.
 *
 * Order is the whole point: "tests pass" after `pnpm test` is evidence, the
 * same sentence before it is a guess. Only the first claim in an unverified
 * stretch is reported, so one bad session is one finding rather than twenty.
 *
 * `tailMessages` exists for BLOCKING. Scanning the whole session is right for
 * measurement, but catastrophic for a gate: a claim made hours ago would reject
 * every commit for the rest of the session. Measurement on this repo's corpus:
 * 33 of 241 commits lived in a session carrying a finding, and all of them
 * would have been rejected. With a tail window the gate only judges what is
 * proximate to the commit, which is the actual risk.
 *
 * @param {string} sessionText Raw session JSONL.
 * @param {{tailMessages?: number}} [options] Omit `tailMessages` to scan everything.
 * @returns {Array<{rule: string, code: string, claim: string, message: string}>}
 */
export function findUnverifiedClaims(sessionText, options = {}) {
  if (typeof sessionText !== 'string' || sessionText === '') return [];

  const tail = options.tailMessages;
  const allLines = sessionText.split(/\r?\n/);
  const linesToScan = typeof tail === 'number' && tail > 0 ? allLines.slice(-tail) : allLines;

  // Pass 1: index every toolResult outcome by call id, and every command a
  // bash_background call actually launched.
  //
  // Two passes rather than a set filled as we walk, because the correlation is
  // a property of the session, not of its line order: a result written before
  // its call still proves the command ran, and a single-pass set would miss it.
  // Building the map first also stops the correlation state from growing for
  // the rest of the session once a verification has succeeded.
  //
  // `backgroundCommands` is what keeps a notice honest. A notice carries no call
  // id, so without this a notice line with no matching call granted evidence on
  // its own — the toolResult path has always required a correlated call, and
  // the notice path must not be a weaker door.
  const resultIsErrorById = new Map();
  const backgroundCommands = new Set();
  // Evidence is collected from the WHOLE session, claims only from the window.
  // The window exists to judge claims proximate to the commit; it must not also
  // expire the evidence behind them. A background job reports asynchronously, so
  // its call can sit far above the notice: measured on this repo, 2 of 28
  // call->notice pairs are more than 20 lines apart, up to 48.
  for (const line of allLines) {
    if (line.trim() === '') continue;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    const content = readContent(parsed);
    if (content !== undefined) {
      for (const part of content) {
        if (part?.type !== 'toolCall' || part.name !== 'bash_background') continue;
        const command = part.arguments?.command;
        if (typeof command === 'string') backgroundCommands.add(command.trim());
      }
    }
    if (parsed?.type !== 'message' || parsed.message?.role !== 'toolResult') continue;
    const callId = parsed.message.toolCallId;
    if (typeof callId === 'string' && callId !== '') {
      resultIsErrorById.set(callId, parsed.message.isError === true);
    }
  }

  // Pass 2: walk the claims in order. Verification only counts when it PASSED —
  // a failed test run followed by "tests pass" is precisely the shortcut this
  // rule exists to catch. A verification with no recorded result stays
  // unverified: no result is no proof.
  const violations = [];
  let verified = false;
  let reported = false;

  for (const line of linesToScan) {
    if (line.trim() === '') continue;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }

    // A background job reports through a notice, not a toolResult: the call has
    // no correlated result, so `resultIsErrorById` can never prove it. Without
    // this branch, running the tests with bash_background leaves the gate blind
    // and it rejects a claim that WAS backed by a real, passing run.
    if (isBackgroundJobNotice(parsed)) {
      const { code, command } = parsedBackgroundNotice(parsed.content);
      // A notice only counts for a command this session actually launched, the
      // same requirement the toolResult path applies to its call id.
      if (
        code === 0 &&
        command !== undefined &&
        backgroundCommands.has(command) &&
        isVerificationCommand(command)
      ) {
        verified = true;
      }
      continue;
    }

    const content = readContent(parsed);
    if (content === undefined) continue;
    const assistant = isAssistantMessage(parsed);

    for (const part of content) {
      if (part?.type === 'toolCall' && part.name === 'bash') {
        const command = part.arguments?.command;
        if (typeof command === 'string' && isVerificationCommand(command)) {
          const passed =
            part.id === undefined
              ? true // no id: cannot correlate, be permissive
              : resultIsErrorById.get(part.id) === false;
          if (passed) verified = true;
        }
        continue;
      }
      if (part?.type !== 'text' || typeof part.text !== 'string') continue;
      if (!assistant) continue;
      if (verified) continue;
      if (reported) continue;

      const matched = CLAIM_PATTERNS.map((pattern) => pattern.exec(part.text)).find(
        (match) => match !== null,
      );
      if (matched === undefined) continue;
      const claim = matched[0].trim();
      if (NEGATION.test(sentenceAround(part.text, matched.index, claim.length))) continue;

      violations.push({
        rule: 'evidence_before_claim',
        code: 'claim-without-evidence',
        claim,
        message: `Claimed "${claim}" before any verification command ran in this session. Run the check first, then claim.`,
      });
      reported = true;
    }
  }

  return violations;
}
