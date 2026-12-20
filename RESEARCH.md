# Motion · what should be a program?

**Recommendation:** treat a movement as an editable request with explicit invariants and permitted variation. First ask when a single request is incompatible with a set of bodies. Evaluate the answer before deciding to build a runtime. [Evidence inventory](PRIOR_ART.md) · [six competing directions](NOVELTY.md) · [Study 01](EXPERIMENTS.md).

## What the evidence changes

**Study 10:** fitting a fixed metatarsal to an entire loaded stance can be impossible even without a root budget. [Real measurements](research/stride-data/README.md) motivated a [certified search for a different contact schedule](studies/10-stride/README.md), keeping all samples. The valuable question is now when an inexpensive switch heuristic needs verification, not whether foot locking is new. [Comparison](BENCHMARKS.md#stride-and-pivot-transfer).

**Measured counterexample:** [Study 02](studies/02-load/README.md) freezes Study 01's poses and asks for admissible contact forces and joint moments. On 10,890 matched frame pairs, the independent paths passed 469 cases that the sharing optimum failed, with no reverse wins. The stress matrix includes repeated poses, and 328 of those 469 wins come from one ankle-limit condition. Treat this as a reason to challenge the objective, not as evidence of population-wide superiority. [Results and controls](BENCHMARKS.md#study-02--frozen-frame-statics).

1. **Behavior has been programmed for decades.** [Improv, SmartBody and Spore](research/programs.md) already encoded scripts, realization and rig specialization. [Drawcall](research/runtime.md) puts procedural authoring on Three. [ProgMoGen and MEOs](research/programs.md) already let AI write constraints or edits. A bespoke language or prompt interface needs a measurable advantage, not a metaphor.
2. **Solvers already know about feet.** [Gleicher, ReConForM, OmniRetarget](research/foundations.md) span spacetime constraints, contact-bearing surface landmarks, conflict visualization and joint/velocity constraints. The question here is whether an edit that solves one body can even belong to a common family. A solver failing to converge is not evidence of impossibility.
3. **Shared weights are not the same as shared intent.** [URMA and XHugWBC](research/physics.md) make single-policy transfer a high bar, while the same training toolkit can generate distinct policies. [Epic](research/tools.md) already combines matching, warping, powered falls and recovery. Report assets, retuning, observation history, retraining and per-body exceptions separately.
4. **Coupled edits and AI critics exist.** [Kim, CoRelate, MOCHI, CoMA and Kinora](research/interaction.md) make simple hand locks, review loops and export gates poor novelty claims. [InterEvolve and PhySA](research/programs.md) also show why execution feedback is useful and why a visual score cannot override physical failure.
5. **The objective itself has precedent.** [Recoverable robustness and bounded-difference networks](research/programs.md) anticipated central solutions close to many feasible realizations. The research opportunity is a testable authoring question, not renaming a mathematical operation. A good result could be a negative finding about an unsuitable representation.

## Hypothesis tested in progressively stronger forms

| Representation | Output / advantage | What would invalidate it |
|---|---|---|
| Sampled clip, matching, root warp | Familiar editable poses, known style; strong baseline with IK. | Sparse interaction coverage or incompatible contact invariants under edits. |
| Procedural host function | Recomputes a path and contacts for new geometry. Smallest inspectable experiment. | Branches proliferate, or a normalized clip and independent IK do equally well. |
| Constrained optimization | Exposes hard bounds and allowed variation; exact scalar case in Study 01. | Intractable coupled contacts, missing physical constraints or late responses. |
| Learned prior or controller | Expressive proposals or feedback under disturbances. | Requires hidden tuning per body, invalid contacts, weak held-out behavior or nonredistributable assets. |
| Hybrid | Learn what looks plausible; project or simulate what must hold. | Projection destroys timing/style, or total latency exceeds an ordinary controller at equal quality. |

A program may compute goals rather than angles. For example `shift` fixes planted sites, duration and horizontal path; anatomy and terrain supply reaches; the solver returns a shared vertical channel plus exceptions, or a contradiction. To compose future modules, first specify which frames, joints and surfaces each controls. Intersect hard conditions, resolve style preferences only on the remaining degrees of freedom, and report conflicts instead of applying last-writer-wins. Time relationships require explicit event ordering; balance, energy, equipment mass, reaction and recovery require a physical state. They are **not** present by calling these four outputs “motion.”

A deeper formulation could be a stateful policy `(intent, body, state, observations, Δt) → (targets, state′, status)`. The current offline study intentionally violates causal observation limits. Keep static shape, structural topology, inertia, site definitions, environment and mutable physical state distinct. Only introduce a portable IR if a host-function + data contract fails a measured cross-host requirement. See [architecture experiments](ARCHITECTURE.md).

## Agent experiment, not an autonomous publisher

1. Translate the request into named sites, event windows, target reference frames, permitted edits, protected facts and explicit unsupported properties. Require clarification or refusal for conflicting hard goals.
2. Retrieve by capabilities, prerequisites, counterexamples, code/data rights and cost. The inventory is a discovery index, not a license grant. Select a simple baseline alongside any new primitive.
3. Generate a minimal source edit or data proposal from a known study; freeze evaluator, hidden cases and input hashes out of the editing process. Never execute network-sourced code in the gallery origin. Use a locked checkout and a disposable, resource-limited offline worker for untrusted proposals.
4. Run headless under fixed samples or simulator substeps. Save trace, rejected cases, engine/version, wall cost and failure reasons. Direct edits to test labels, camera, duration, mesh scale or contact windows invalidate the trial.
5. Inspect neutral full-body front, side and oblique renders at identical speed. Show extrema, witness frames and neighboring samples, including failures. Use [optional fal reviewers](research/fal.md) only with authorized inputs. Distinguish a broken knee branch, floating heel or temporal pop from an artistic preference.
6. Compare FK, contact, continuity, timing and actual force/energy metrics where available. Numerical constraints veto a proposal; blind visual preference ranks surviving alternatives. Track reviewer false alarms and missed known defects.
7. Change one responsible field or module. Preserve an immutable baseline and record a patch, rationale, before/after errors and side effects. Reject any protected regression and count failed attempts.
8. Replay a locked matrix, then score once on a disjoint rig × environment × disturbance set. Compare no agent, numeric feedback, visual feedback and both at equal attempts and wall budget. Report failures per request, total recovery edits, time to first verified result, reviewer calibration and held-out pass rate.
9. Publish only after a person reviews source, rights, reproduction, unsupported regimes and every counterexample. Store the tested version and checksums with the study. Never substitute generated pixels for a run or allow a critic to change the evaluator.

The [operator skill](skills/motion/SKILL.md) and [review workflow](workflows/README.md) implement the local numerical loop for bounded mesh refinement, deterministic re-execution and a rendered review handoff. The broader blinded comparison above remains a protocol. No model training, automatic publication, autonomous visual verdict or untrusted-code service is implied.
