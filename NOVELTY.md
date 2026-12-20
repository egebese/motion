# What is left after attacking the idea?

**11:** [The gaming comparison](studies/11-escort/README.md) refutes a visual superiority story versus a strong independent solve. The [closest commercial precedent](research/escort-prior.md) even includes per-phase speed maps and a Unity mover. A useful package can still be worth using without being a scientific first. The narrower research question concerns verifiable exclusions under changing contact membership.

**10c:** [Combining interval rejection with the moving pivot bound](research/stride-roll/tempo-results.md) handles disjoint feasible tempo intervals and supplies a replayable nearest-clock witness. The same study gives a simpler two-frame obstruction and a negative result against the two-extrema baseline. This is not a general claim of new contact optimization.

**Later finding · Study 10.** [A negative-cycle certificate can follow a heel/forefoot switch](studies/10-stride/README.md#10b--move-the-proof-with-the-pivot) even when its original observations disappear. Projected span changes allow independent bounds on the sum across legs. This is a more specific candidate than combining IK and retargeting. [Prior work and threats](research/stride-prior.md) · [tested limits](BENCHMARKS.md#stride-and-pivot-transfer). The simple two-extrema alternative tied at every recorded speed. Keep the claim about *proof and search*, not superior-looking motion or being first. The scores below are still the original pre-pilot judgments.

Decision note · 2026-12-18 · written before the pilot. This is a falsification shortlist, not a patent, priority opinion or production plan. Scores are judgments, not experimental measurements. No algorithmic first is claimed.

## Six competing directions

Score 1 (weak) to 5 (strong). O = technical originality remaining after attack, R = research information gain, D = developer value, V = visible demonstration, G = generalization potential, F = feasibility with an open, small experiment, E = open ecosystem, A = compatibility with generative AI, P = production impact. Equal weights; break ties by what can be falsified without proprietary assets. A crowded field can still have high research value. A high feasibility score is **not** confidence that the hypothesis is true.

| Candidate | O | R | D | V | G | F | E | A | P | /45 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| A · Minimum adaptation budget for a family of rigs | 3 | 5 | 5 | 4 | 3 | 5 | 5 | 4 | 4 | 38 |
| B · Shared contact event repair for two actors and a prop | 3 | 4 | 5 | 5 | 4 | 3 | 4 | 4 | 5 | 37 |
| C · Physics controller with morphology-conditioned recovery | 2 | 4 | 4 | 5 | 5 | 2 | 3 | 4 | 5 | 34 |
| D · Motion defect search and counterexample reduction | 2 | 4 | 5 | 3 | 4 | 4 | 5 | 5 | 4 | 36 |
| E · Contact-preserving compression under edits | 3 | 4 | 4 | 3 | 4 | 3 | 4 | 3 | 4 | 32 |
| F · Natural language to executable movement operators | 1 | 2 | 4 | 5 | 4 | 4 | 4 | 5 | 4 | 33 |

**A wins narrowly, not universally.** Double visual and production weights and B wins 47–46. If the intended outcome is robust interactive characters today rather than a testable open question, use an existing matching/IK/physics stack. Generalization is deliberately discounted for A: scalar convex intervals are an unusually friendly case.

### A — When must one motion become several?

Ask about a *family* before solving any individual instance: hold phase, horizontal progression, feet and knee limits fixed. What smallest worst-case per-instance departure from one normalized pelvis curve is unavoidable? Can two original constraints identify who forced it, and can a separate checker verify both the lower bound and a matching realization? An infeasible individual must be distinguished from an incompatible family. A transfer tool could use that distinction to recommend changing stance rather than training a better prior.

**Attack.** [Kulpa 2005](https://inria.hal.science/inria-00000220), [Spore](https://chrishecker.com/images/c/cb/Sporeanim-siggraph08.pdf), [ReConForM](https://doi.org/10.1111/cgf.70028), [XRetarget](https://arxiv.org/abs/2612.23821), [Epic foot placement](https://dev.epicgames.com/documentation/unreal-engine/API/Plugins/AnimationWarpingRuntime/FFootPlacementPelvisSettings) and [ozz](https://github.com/guillaumeblanc/ozz-animation/blob/master/samples/foot_ik/sample_foot_ik.cc) already cover generalization, contacts, correction or limits. Even the optimization is related to [recoverable robustness](https://arxiv.org/abs/1604.01542), [difference constraints](https://ics.uci.edu/~dechter/publications/r10.pdf) and [distance transforms](https://theoryofcomputing.org/articles/v008a019). Do not pitch a new IK solver, interval algorithm or universal metric. Candidate contribution: a reproducible *authoring diagnostic* with source-level conflict localization and an independently checkable cost of sharing. Search did not establish precedence for that exact evaluation; absence is not novelty.

**Kill test.** Compare against a generic constraint solver, independent per-rig solutions, a greedy clamp and simple geometry normalization. If the radius disagrees with the general solver, the method is wrong. If a change of reference removes the conflict, report a coordinate artifact. If a slip-free pose still looks bad or violates unmodeled limits, the scope is too narrow. If witnesses do not shorten repair or predict out-of-sample failures beyond simpler diagnostics, retain a benchmark, not a research claim.

### B — Which handshake event should move?

Represent approach, grasp, ownership and release as shared time windows in an object frame. Minimize shifts to authored beats when reach, grasp pose and hand velocity conflict. [Synchronized multi-character editing](https://doi.org/10.1145/1531326.1531385), [PriMoRetarget](https://arxiv.org/abs/2610.12642), CHOIS/CG-HOI and Epic paired interaction workflows rule out synchronization or retargeting as contributions. Candidate algorithm *hypothesis*: price discrete ownership changes separately from continuous drift and produce a smallest conflicting subset of authored beats. Attack with generic scheduling + IK and constrained trajectory optimization; compare release order, simultaneous grip residual, impulse discontinuity and edits per beat at matched solve time. Stop if preserving order requires arbitrary task-specific rules or no gain over these baselines. Strong alternate if A fails.

### C — Can the same controller recover after inertia changes?

Condition a feedback controller on segment inertia and support state, not just bone lengths. Test unseen mass redistribution at fixed appearance and identical disturbance impulses. [DeepMimic](https://xbpeng.github.io/projects/DeepMimic/), AMP/ASE, embodiment-conditioned RL, active ragdolls and Unreal Physical Animation already own tracking, recovery and blending. Compare with tuned per-body PD, domain randomization and conditioned policies; measure fall frequency, torque saturation, response latency and energy. A candidate question is calibrated refusal outside the policy's viable region, not merely conditioning a policy. Reject if a speed/strength normalization explains the gain. Training, simulator bias and model rights make this a poor first discriminator.

### D — Can a failure be compressed into a useful regression case?

Find a *smallest reproducible change* in rig, scene and phase that causes a failure under fixed replay; rank by stability under perturbation. [RSS adversarial locomotion testing](https://www.roboticsproceedings.org/rss20/p057.html), [SRTR](https://ijcai.org/proceedings/2018/681), [InterEvolve](https://arxiv.org/abs/2610.02196), commercial physics assistants and conventional delta debugging all weaken novelty. Compare random, stratified, adversarial and reduced search at equal simulation calls. Hold out entire rig families; measure distinct reproducible failures, localization precision and blinded human repair time. Stop if only threshold crossings or camera-specific defects increase. Use a simple instance of this method for A regardless.

### E — Which samples must survive retargeting?

Choose a rate–distortion objective over *post-edit* contact errors across rigs, not source quaternion error. Compare [ACL](https://github.com/nfrechette/acl), ozz, [Riot's skeletal compression](https://technology.riotgames.com/news/compressing-skeletal-animation-data), [collision-aware compression](https://www.dgp.toronto.edu/projects/rigid-body-compression/collision-aware-and-online-compression-of-rigid-body-simulations-via-integrated-error-minimization-sca-2018-compressed-jeruzalski-et-al.pdf) and [neural compression](https://doi.org/10.1145/3829340.3842192). Compression, joint importance and event awareness are not new. Candidate: allocate bits via how much they erode a certified feasible region after edits. Require a better frontier of bytes, decode cost and held-out task error than an end-effector-aware codec plus contact keys. Reject a codec that just stores extra tracks without charging their bytes.

### F — Could code replace clips?

[Improv](https://mrl.cs.nyu.edu/publications/sig96-improv/sig96-improv.pdf), [SmartBody](https://www.ifaamas.org/Proceedings/aamas08/proceedings/pdf/paper/AAMAS08_0779.pdf), [Drawcall](https://github.com/drawcall-ai/animate), [ProgMoGen](https://github.com/HanchaoLiu/ProgMoGen), [MEOs](https://purvigoel.github.io/iterative-motion-editing), [TRACE](https://arxiv.org/abs/2610.21515), [Agentic Programming](https://arxiv.org/abs/2612.25288) and commercial rig graphs already implement major portions. Treat executable motion, retrieval and multi-turn edits as reuse and integration. Compare typed host functions, a constrained data format and natural-language edits on the same hidden cases; measure valid executions, preservation of untouched constraints and total authoring time. No DSL until a documented safety, portability or analysis need survives those alternatives.

## Classification and decision boundary

* **Reuse:** established IK/FK, numerical envelopes, constraint graphs, rig semantics, renderers, physics engines and clip sampling. Reuse mathematics independently of code licensing.
* **Engineering:** deterministic study bundles, replay, diagnostics, links from numbers to frames, reference-frame controls, headless verification and authoring APIs.
* **Possibly useful combination:** an editable program with a quantified cross-rig adaptation allowance and traceable conflict. Not proof of a new technique.
* **Potential original algorithm, not demonstrated:** preserve tight conflict explanations when extending this test to coupled pelvis translation/rotation, multiple admissible knee branches and optional contacts without enumerating every mode. Compare against exact small mixed-integer instances and convex relaxations first. No extrapolation of scalar sufficiency.
* **Unverified hypothesis:** reporting a tight lower bound and its physical causes changes artist/agent decisions more usefully than returning the best-looking pose. Requires a controlled repair study, not a visual reel.

Prior-art search terms, evidence boundaries and implementation references: [index](PRIOR_ART.md). Pilot design and the exact domain of each guarantee: [protocol](EXPERIMENTS.md).

## Decision after the synthetic experiments · 2026-12-18

The strongest narrower question is **when can an editor certify that a small change is enough, and which failure survives the edit?** The [equal-budget test](BENCHMARKS.md#study-03--bounded-repair-under-load) adds seven complete static paths beyond geometric projection. This is not a new optimum theorem: the search explicitly contains that comparator, six gains share a placement and the moving-frame comparison goes the other way on the common successes. The experiment supports a bounded *pose-editing* diagnostic, not better physical motion in general. The [delayed response](studies/04-recovery/README.md) illustrates a different failure mechanism with established capture-point theory, not a new recovery controller.

Do not promote any pre-pilot score to a measured novelty or productivity claim. The decisive comparison is now against a dynamics-constrained smooth optimizer and a blinded repair task. If the editor neither reduces correction cost nor helps locate the binding cause, retain the tests and drop the proposed authoring abstraction. No new language, pretrained controller or integrated production runtime follows from the trace transfers.
