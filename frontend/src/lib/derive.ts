import {
  FIXED_DECISIONS,
  PRIORITY_RANK,
  getEffectivePriority,
} from "./decisions";
import {
  evaluateSingleFinding,
  extractComparableValue,
  extractVagueHighlights,
} from "./rules";
import {
  ChecklistItem,
  Choice,
  ConflictRecord,
  DecisionView,
  DerivedProject,
  EffectiveStatus,
  EvaluatedFinding,
  Message,
  Project,
  SourceAttribution,
  StoredFinding,
} from "./schema";
import { getSketchTraitMeta } from "./sketches";

interface DecisionMeta {
  id: string;
  title: string;
  priority: "high" | "medium" | "low";
  question: string;
  isCustom: boolean;
  isFollowUp: boolean;
  triggeredBy?: string;
}

function areDatesSemanticallyColliding(
  a: StoredFinding,
  b: StoredFinding
): boolean {
  const la = a.quote.toLowerCase();
  const lb = b.quote.toLowerCase();
  const earlyRe = /\b(next week|this week|tomorrow|today|asap|quickly|friday)\b/;
  const lateRe = /\b(next month|end of (?:the )?(?:next )?month|month[\s-]end)\b/;
  return (earlyRe.test(la) && lateRe.test(lb)) || (lateRe.test(la) && earlyRe.test(lb));
}

function detectConflicts(
  decision: DecisionMeta,
  activeEvaluated: EvaluatedFinding[],
  project: Project
): ConflictRecord | null {
  if (activeEvaluated.length < 2) return null;

  const nonDiscarded = activeEvaluated.filter(
    (e) => e.outcome !== "discarded" && e.outcome !== "ruled_out"
  );
  if (nonDiscarded.length < 2) return null;

  // Check explicit human resolution for this decision
  const resolutions = project.choices.filter(
    (c): c is Extract<Choice, { type: "resolve_conflict" }> =>
      c.type === "resolve_conflict" && c.decision === decision.id
  );
  const latestResolution = resolutions[resolutions.length - 1];

  // Check numeric / value pairs first
  for (let i = 0; i < nonDiscarded.length; i++) {
    for (let j = i + 1; j < nonDiscarded.length; j++) {
      const fA = nonDiscarded[i].finding;
      const fB = nonDiscarded[j].finding;
      if (fA.quote.toLowerCase() === fB.quote.toLowerCase()) continue;

      const valA = extractComparableValue(decision.id, fA.quote);
      const valB = extractComparableValue(decision.id, fB.quote);

      let kind: "numeric" | "semantic" | null = null;
      let summary = "";

      if (valA && valB && valA.value !== valB.value) {
        kind = "numeric";
        summary = `Two different values for ${decision.title.toLowerCase()}: "${valA.value}" vs "${valB.value}".`;
      } else if (
        decision.id === "deadline" &&
        areDatesSemanticallyColliding(fA, fB)
      ) {
        kind = "semantic";
        summary = `Timing pulls in two directions: "${fA.quote}" vs "${fB.quote}".`;
      }

      if (kind) {
        const isSameResolution =
          latestResolution &&
          ((latestResolution.keepFindingId === fA.id &&
            latestResolution.supersededFindingId === fB.id) ||
            (latestResolution.keepFindingId === fB.id &&
              latestResolution.supersededFindingId === fA.id) ||
            latestResolution.resolution === "keep_tbc");

        return {
          id: `conflict:${decision.id}:${fA.id}:${fB.id}`,
          decision: decision.id,
          decisionTitle: decision.title,
          kind,
          findingA: fA,
          findingB: fB,
          summary,
          resolved: Boolean(isSameResolution),
          resolution: isSameResolution ? latestResolution.resolution : undefined,
          resolutionNote: isSameResolution ? latestResolution.note : undefined,
        };
      }
    }
  }

  return null;
}

/**
 * ONE pure function builds the entire review, brief, checklist, questions,
 * exclusions, conflicts, and readiness state from immutable messages,
 * findings, and append-only human choices.
 */
export function deriveProject(project: Project): DerivedProject {
  const messagesById = new Map<string, Message>(
    project.messages.map((m) => [m.id, m])
  );

  const removedIds = new Set(
    project.choices
      .filter(
        (c): c is Extract<Choice, { type: "remove_finding" }> =>
          c.type === "remove_finding"
      )
      .map((c) => c.findingId)
  );

  const supersededIds = new Set(
    project.choices
      .filter(
        (c): c is Extract<Choice, { type: "resolve_conflict" }> =>
          c.type === "resolve_conflict" &&
          c.supersededFindingId !== undefined
      )
      .map((c) => c.supersededFindingId as string)
  );

  // Evaluate all findings through Rules 1-4 and 6
  const evaluatedAll: EvaluatedFinding[] = project.findings.map((finding) => {
    const base = evaluateSingleFinding(finding, messagesById);
    return {
      ...base,
      removed: removedIds.has(finding.id),
      superseded: supersededIds.has(finding.id),
    };
  });

  // Check semantic cross-message conflict: deadline "next week" vs content_owner "next month"
  const activeAll = evaluatedAll.filter(
    (e) => !e.removed && !e.superseded && e.outcome !== "discarded"
  );

  // Determine which dynamic follow-up decisions should appear
  const allRawLower = project.messages
    .map((m) => m.rawText.toLowerCase())
    .join("\n");
  const bookingTriggered =
    /\b(booking|appointment|appointments|book\s+a\s+slot|reserve)\b/.test(
      allRawLower
    ) &&
    !activeAll.some(
      (e) =>
        e.finding.decision === "features" &&
        e.outcome === "ruled_out" &&
        /\bbooking\b/i.test(e.finding.quote)
    );
  const shopTriggered = /\b(online\s+store|e-?commerce|shop|checkout|cart|store)\b/.test(
    allRawLower
  );

  const decisionList: DecisionMeta[] = [];
  for (const def of FIXED_DECISIONS) {
    if (def.isFollowUp) {
      if (def.id === "booking_mode" && !bookingTriggered) continue;
      if (def.id === "shop_payment_delivery" && !shopTriggered) continue;
    }
    decisionList.push({
      id: def.id,
      title: def.title,
      priority: getEffectivePriority(def, project.isDesignWork),
      question: def.question,
      isCustom: false,
      isFollowUp: Boolean(def.isFollowUp),
      triggeredBy: def.triggeredBy,
    });
  }
  for (const custom of project.customDecisions) {
    decisionList.push({
      id: custom.id,
      title: custom.title,
      priority: custom.priority,
      question: custom.question,
      isCustom: true,
      isFollowUp: false,
    });
  }

  // Sort by priority (High -> Medium -> Low), keeping defined order within tier
  decisionList.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);

  // Also check cross-decision timing contradiction (deadline vs content_owner)
  const crossDateConflict = (() => {
    const dFindings = activeAll.filter(
      (e) => e.finding.decision === "deadline" && e.outcome !== "ruled_out"
    );
    const cFindings = activeAll.filter(
      (e) => e.finding.decision === "content_owner" && e.outcome !== "ruled_out"
    );
    for (const d of dFindings) {
      for (const c of cFindings) {
        if (areDatesSemanticallyColliding(d.finding, c.finding)) {
          const resolutions = project.choices.filter(
            (ch): ch is Extract<Choice, { type: "resolve_conflict" }> =>
              ch.type === "resolve_conflict" && ch.decision === "deadline"
          );
          const latest = resolutions[resolutions.length - 1];
          const resolved =
            Boolean(latest) &&
            ((latest.keepFindingId === d.finding.id &&
              latest.supersededFindingId === c.finding.id) ||
              (latest.keepFindingId === c.finding.id &&
                latest.supersededFindingId === d.finding.id) ||
              latest.resolution === "keep_tbc");
          return {
            id: `conflict:deadline_content:${d.finding.id}:${c.finding.id}`,
            decision: "deadline",
            decisionTitle: "Deadline vs. content arrival",
            kind: "semantic" as const,
            findingA: d.finding,
            findingB: c.finding,
            summary: `Launch target "${d.finding.quote}" collides with "${c.finding.quote}".`,
            resolved,
            resolution: resolved ? latest?.resolution : undefined,
            resolutionNote: resolved ? latest?.note : undefined,
          };
        }
      }
    }
    return null;
  })();

  const conflicts: ConflictRecord[] = [];
  const decisions: DecisionView[] = [];

  for (const meta of decisionList) {
    const forDecision = evaluatedAll.filter(
      (e) => e.finding.decision === meta.id
    );
    const active = forDecision.filter(
      (e) => !e.removed && !e.superseded && e.outcome !== "discarded"
    );

    let conflict = detectConflicts(meta, active, project);
    if (!conflict && meta.id === "deadline" && crossDateConflict) {
      conflict = crossDateConflict;
    }

    if (conflict) {
      conflicts.push(conflict);
    }

    // Apply Rule 5 to evaluated findings if conflict is open
    const annotatedFindings: EvaluatedFinding[] = forDecision.map((e) => {
      if (
        conflict &&
        !conflict.resolved &&
        !e.removed &&
        !e.superseded &&
        (e.finding.id === conflict.findingA.id ||
          e.finding.id === conflict.findingB.id)
      ) {
        return {
          ...e,
          outcome: "unclear" as const,
          firedRule: 5,
          ruleReason: `Rule 5: ${conflict.summary}`,
        };
      }
      return e;
    });

    const activeAnnotated = annotatedFindings.filter(
      (e) => !e.removed && !e.superseded && e.outcome !== "discarded"
    );

    // Check explicit human choices for this decision (latest wins for explicit human decisions)
    const manualStatuses = project.choices.filter(
      (c): c is Extract<Choice, { type: "set_status" }> =>
        c.type === "set_status" && c.decision === meta.id
    );
    const latestManual = manualStatuses[manualStatuses.length - 1];

    const clientConfirms = project.choices.filter(
      (c): c is Extract<Choice, { type: "client_confirm_answer" }> =>
        c.type === "client_confirm_answer" && c.decision === meta.id
    );
    const latestClientConfirm = clientConfirms[clientConfirms.length - 1];

    const edits = project.choices.filter(
      (c): c is Extract<Choice, { type: "edit_brief_line" }> =>
        c.type === "edit_brief_line" && c.decision === meta.id
    );
    const latestEdit = edits[edits.length - 1];

    let status: EffectiveStatus = "missing";
    let sourceBadge: SourceAttribution | null = null;
    let briefLine = "To be confirmed";
    let originalQuote: string | null = null;
    let reasonSummary = "Not mentioned in the request.";

    const firstConfirmedFinding = activeAnnotated.find(
      (e) => e.outcome === "confirmed"
    );
    const firstRuledOutFinding = activeAnnotated.find(
      (e) => e.outcome === "ruled_out"
    );
    const firstUnclearFinding = activeAnnotated.find(
      (e) => e.outcome === "unclear"
    );

    // Base status from deterministic rules
    if (conflict && !conflict.resolved) {
      status = "unclear";
      sourceBadge = "Quoted from the request";
      originalQuote = `"${conflict.findingA.quote}" vs "${conflict.findingB.quote}"`;
      briefLine = "To be confirmed (conflict open)";
      reasonSummary = conflict.summary;
    } else if (latestClientConfirm) {
      status = "confirmed";
      sourceBadge = "Confirmed by the client";
      briefLine = latestClientConfirm.answerText;
      originalQuote = firstConfirmedFinding?.finding.quote ?? firstUnclearFinding?.finding.quote ?? null;
      reasonSummary = "Confirmed via client read-back.";
    } else if (latestManual) {
      status = latestManual.status;
      sourceBadge =
        latestManual.actor === "client"
          ? "Confirmed by the client"
          : "Added by you";
      briefLine =
        latestManual.value?.trim() ||
        firstConfirmedFinding?.finding.displayLabel ||
        firstRuledOutFinding?.finding.displayLabel ||
        firstUnclearFinding?.finding.displayLabel ||
        (latestManual.status === "unclear" ? "To be confirmed" : "Set manually");
      originalQuote =
        firstConfirmedFinding?.finding.quote ??
        firstUnclearFinding?.finding.quote ??
        firstRuledOutFinding?.finding.quote ??
        null;
      reasonSummary =
        latestManual.note ||
        (latestManual.actor === "client"
          ? "Confirmed by the client."
          : "Set manually by you.");
    } else if (conflict?.resolved && conflict.resolution === "keep_tbc") {
      status = "unclear";
      sourceBadge = "Added by you";
      originalQuote = `"${conflict.findingA.quote}" vs "${conflict.findingB.quote}"`;
      briefLine = "To be confirmed";
      reasonSummary = "Conflict kept open as To be confirmed.";
    } else if (firstConfirmedFinding) {
      status = "confirmed";
      sourceBadge =
        firstConfirmedFinding.finding.origin === "manual"
          ? "Added by you"
          : firstConfirmedFinding.finding.origin === "client"
            ? "Confirmed by the client"
            : "Quoted from the request";
      originalQuote = firstConfirmedFinding.finding.quote;
      briefLine = firstConfirmedFinding.finding.displayLabel;
      reasonSummary = firstConfirmedFinding.ruleReason;
    } else if (firstUnclearFinding) {
      status = "unclear";
      sourceBadge = "Quoted from the request";
      originalQuote = firstUnclearFinding.finding.quote;
      briefLine = "To be confirmed";
      reasonSummary = firstUnclearFinding.ruleReason;
    } else if (firstRuledOutFinding) {
      status = "ruled_out";
      sourceBadge = "Quoted from the request";
      originalQuote = firstRuledOutFinding.finding.quote;
      briefLine = `Ruled out: ${firstRuledOutFinding.finding.displayLabel}`;
      reasonSummary = firstRuledOutFinding.ruleReason;
    }

    // Apply inline brief edit if present — keeps original quote beside it!
    let editedText: string | null = null;
    if (latestEdit) {
      editedText = latestEdit.text;
      briefLine = latestEdit.text;
      sourceBadge = "Edited by you";
    }

    decisions.push({
      id: meta.id,
      title: meta.title,
      priority: meta.priority,
      isCustom: meta.isCustom,
      isFollowUp: meta.isFollowUp,
      triggeredBy: meta.triggeredBy,
      preparedQuestion: meta.question,
      status,
      sourceBadge,
      findings: annotatedFindings,
      activeFindings: activeAnnotated,
      briefLine,
      editedText,
      originalQuote,
      conflict,
      reasonSummary,
    });
  }

  // Counts (always reconciled directly from decisions!)
  const openConflicts = conflicts.filter((c) => !c.resolved);
  const counts = {
    confirmed: decisions.filter((d) => d.status === "confirmed").length,
    unclear: decisions.filter((d) => d.status === "unclear").length,
    missing: decisions.filter((d) => d.status === "missing").length,
    ruledOut: decisions.filter((d) => d.status === "ruled_out").length,
    conflicts: openConflicts.length,
    highOpen: decisions.filter(
      (d) =>
        d.priority === "high" &&
        (d.status === "unclear" || d.status === "missing")
    ).length,
  };

  const readinessBlockers = decisions.filter(
    (d) =>
      (d.priority === "high" &&
        (d.status === "unclear" || d.status === "missing")) ||
      (d.conflict && !d.conflict.resolved)
  );
  const readyToQuote = readinessBlockers.length === 0;
  const readinessLabel = readyToQuote
    ? "Ready to quote"
    : readinessBlockers.length === 1
      ? "1 answer needed before you quote"
      : `${readinessBlockers.length} answers needed before you quote`;

  // Top ≤5 questions, most important first, referencing quoted vague/conflict words
  const openForQuestions = decisions
    .filter((d) => d.status === "unclear" || d.status === "missing")
    .sort((a, b) => {
      const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (pDiff !== 0) return pDiff;
      // Open conflicts first, then unclear, then missing
      const sRank = (d: DecisionView) =>
        d.conflict && !d.conflict.resolved ? 0 : d.status === "unclear" ? 1 : 2;
      return sRank(a) - sRank(b);
    });

  const topQuestions = openForQuestions.slice(0, 5).map((d) => {
    let q = d.preparedQuestion;
    let basis = "Missing";
    if (d.conflict && !d.conflict.resolved) {
      q = `You mentioned "${d.conflict.findingA.quote}" and "${d.conflict.findingB.quote}". Which one applies?`;
      basis = "Conflict";
    } else if (d.status === "unclear" && d.originalQuote) {
      if (d.id === "deadline") {
        q = `You said "${d.originalQuote}". What exact date do you need this by?`;
      } else if (d.id === "look_and_feel") {
        q = `You said "${d.originalQuote}". What should it look like, or can you share one example?`;
      } else {
        q = `You mentioned "${d.originalQuote}". ${d.preparedQuestion}`;
      }
      basis = "Unclear";
    }
    return {
      decision: d.id,
      title: d.title,
      priority: d.priority,
      question: q,
      basis,
    };
  });

  // Exclusions block: STRICTLY only items the client explicitly ruled out
  const exclusions: DerivedProject["exclusions"] = [];
  for (const e of activeAll) {
    if (e.outcome === "ruled_out") {
      const msg = messagesById.get(e.finding.messageId);
      const dec = decisionList.find((d) => d.id === e.finding.decision);
      exclusions.push({
        decision: e.finding.decision,
        title: dec?.title ?? e.finding.decision,
        quote: e.finding.quote,
        line: e.finding.line,
        messageLabel: msg?.label ?? "Request",
      });
    }
  }

  // Meaningful tech-freelancer Deliverables Checklist (tangible handover items only —
  // skips meta fields like Goal, Budget, Approver, and Support unless added manually).
  const toggleMap = new Map<string, boolean>();
  const customItems: Array<{ id: string; label: string }> = [];
  for (const c of project.choices) {
    if (c.type === "toggle_checklist") {
      toggleMap.set(c.itemId, c.checked);
    } else if (c.type === "add_checklist_item") {
      customItems.push({ id: c.itemId, label: c.label });
    }
  }

  const checklist: ChecklistItem[] = [];
  const pushCheck = (
    id: string,
    label: string,
    status: ChecklistItem["status"],
    sourceNote: string
  ) => {
    checklist.push({
      id,
      label,
      checked: toggleMap.get(id) ?? false,
      status,
      sourceNote,
    });
  };

  const decById = new Map(decisions.map((d) => [d.id, d]));

  // 1. Primary deliverable
  const deliv = decById.get("deliverable");
  if (deliv && deliv.status !== "ruled_out") {
    pushCheck(
      "dec:deliverable",
      deliv.status === "confirmed"
        ? `Build and deploy: ${deliv.briefLine}`
        : "Core deliverable — To be confirmed",
      deliv.status,
      deliv.sourceBadge ?? "Not mentioned yet"
    );
  }

  // 2. Pages / screens
  const pages = decById.get("pages");
  if (pages && pages.status !== "ruled_out") {
    pushCheck(
      "dec:pages",
      pages.status === "confirmed"
        ? `Pages / screens: ${pages.briefLine}`
        : "Confirm final page / screen list — To be confirmed",
      pages.status,
      pages.sourceBadge ?? "Not mentioned yet"
    );
  }

  // 3. Each confirmed feature as its own concrete tickable item
  const feat = decById.get("features");
  if (feat && feat.status !== "ruled_out") {
    const confirmedFeatureFindings = feat.activeFindings.filter(
      (ef) => ef.outcome === "confirmed"
    );
    if (feat.editedText) {
      pushCheck("dec:features", feat.editedText, "confirmed", "Edited by you");
    } else if (confirmedFeatureFindings.length > 0) {
      const seen = new Set<string>();
      for (const ef of confirmedFeatureFindings) {
        const key = ef.finding.displayLabel.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        pushCheck(
          `feat:${ef.finding.id}`,
          ef.finding.displayLabel,
          "confirmed",
          feat.sourceBadge ?? "Quoted from the request"
        );
      }
    } else if (feat.status === "confirmed") {
      pushCheck(
        "dec:features",
        feat.briefLine,
        "confirmed",
        feat.sourceBadge ?? "Added by you"
      );
    } else {
      pushCheck(
        "dec:features",
        "Confirm required features — To be confirmed",
        feat.status,
        feat.sourceBadge ?? "Not mentioned yet"
      );
    }
  }

  // 4. Triggered follow-up deliverables (booking mode / shop payment & delivery)
  for (const followId of ["booking_mode", "shop_payment_delivery"]) {
    const fd = decById.get(followId);
    if (fd && fd.status !== "ruled_out") {
      pushCheck(
        `dec:${followId}`,
        fd.status === "confirmed"
          ? `${fd.title}: ${fd.briefLine}`
          : `${fd.title} — To be confirmed`,
        fd.status,
        fd.sourceBadge ?? "Not mentioned yet"
      );
    }
  }

  // 5. Client content / assets received (blocks launch if missing)
  const content = decById.get("content_owner");
  if (content && content.status !== "ruled_out") {
    pushCheck(
      "dec:content_owner",
      content.status === "confirmed"
        ? `Receive content & assets (${content.briefLine})`
        : "Receive final text & images — To be confirmed",
      content.status,
      content.sourceBadge ?? "Not mentioned yet"
    );
  }

  // 6. Hosting / domain handover (included when stated or confirmed)
  const hosting = decById.get("hosting_accounts");
  if (hosting && hosting.status === "confirmed") {
    pushCheck(
      "dec:hosting_accounts",
      `Domain & hosting setup (${hosting.briefLine})`,
      "confirmed",
      hosting.sourceBadge ?? "Quoted from the request"
    );
  }

  // 7. Definition of Done / QA acceptance check
  const dod = decById.get("definition_of_done");
  if (dod && dod.status !== "ruled_out") {
    pushCheck(
      "dec:definition_of_done",
      dod.status === "confirmed"
        ? `Acceptance check: ${dod.briefLine}`
        : "Agree on acceptance criteria — To be confirmed",
      dod.status,
      dod.sourceBadge ?? "Not mentioned yet"
    );
  }

  // 8. Custom deliverables added directly on the Brief
  for (const item of customItems) {
    pushCheck(item.id, item.label, "custom", "Added by you");
  }

  // Visual trait selections (latest stance per sketchId:traitId)
  const traitMap = new Map<
    string,
    { sketchId: string; traitId: string; stance: "like" | "dislike" | "neutral" }
  >();
  for (const c of project.choices) {
    if (c.type === "visual_trait_mark") {
      traitMap.set(`${c.sketchId}:${c.traitId}`, {
        sketchId: c.sketchId,
        traitId: c.traitId,
        stance: c.stance,
      });
    }
  }
  const liked: DerivedProject["visualTraits"]["liked"] = [];
  const disliked: DerivedProject["visualTraits"]["disliked"] = [];
  for (const v of traitMap.values()) {
    const meta = getSketchTraitMeta(v.sketchId, v.traitId);
    if (!meta) continue;
    if (v.stance === "like") liked.push({ ...v, ...meta });
    if (v.stance === "dislike") disliked.push({ ...v, ...meta });
  }

  const vagueHighlights = extractVagueHighlights(project.messages);

  return {
    decisions,
    conflicts,
    openConflicts,
    counts,
    readyToQuote,
    readinessLabel,
    readinessBlockers,
    topQuestions,
    exclusions,
    checklist,
    vagueHighlights,
    visualTraits: { liked, disliked },
  };
}
