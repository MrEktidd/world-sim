# 0.4.24 · National Direction (draft)

## Intent

The first decades should create distinct civilizations rather than another simulation of microscopic tasks. This update is a small, playable governance layer on top of the existing laws and local priorities. It introduces no currency, faction census, tax engine, bureaucracy simulation or new daily pass.

### Government → Policies: National direction

Pick a direction to preview its actual policy package. The proposal shows each law as enabled/disabled, whether it will change, and the reason an unavailable change is skipped. The six directions are:

- **Provision first:** reserve protection, measured rations when unlocked, disengage guild labour and levy; suggested Provisions local priority.
- **Grow the homeland:** enable internal resettlement and protect reserves; revoke frontier mandate/levy; suggested Balanced priority. Immigration remains the player's independent decision.
- **Build and trade:** guild labour when unlocked and protected reserves; suggested Materials priority.
- **Open the frontier:** extended frontier reach, protected reserves and civilian workers; suggested Balanced priority. Claims still cost actual diplomatic standing.
- **Invest in knowledge:** protected reserves and ordinary labour; suggested Knowledge priority after Record Keeping.
- **Guard the nation:** levy with its existing costs, reserve protection and restrained frontier policy; suggested Balanced priority.

The default target is national laws only. Select an individual owned settlement or all owned settlements to include priority changes. The player explicitly sees the local effects; a plan never automatically changes existing orders, workforce assignments, immigration, export objectives, migration beyond the existing law, or budget. Unlisted laws remain unchanged. These are suggested strategies rather than compulsory classes or an AI manager; the original individual toggles and local priority buttons remain.

A proposal is computed only when the active panel is presented or the player changes a selection. The enactment command re-checks its exact preview against the current state before it applies any change. A newly unlocked law, changed policy, militia recruitment or lost/new settlement invalidates a stale proposal rather than silently changing the approved scope. Unavailable items are clearly labeled and excluded. A successful enactment creates one Chronicle entry and is atomic; it introduces no new saved plan or daily scans.

### New local Knowledge priority

Record Keeping unlocks a genuinely different town specialization. A town focused on Knowledge gains +25% deliberate research output; its wild food (gathering/hunting/fishing) is −10%, and timber and surface stone output −15%. It does not grant free research, affect practical XP, create researchers, or speed other towns. Existing specialist multipliers and workforce limits still apply. The research choice, crew preview, active ETA/gamebar and actual production all use the same local productivity formula. Existing Balanced, Provisions and Materials effects are unchanged.

This encourages a larger nation to establish intellectual centers supported by specialized food/material towns, rather than needing a more detailed simulation of individual scholars. The Knowledge mandate is intentionally gated by the existing Record Keeping research; it does not grant the tech.

## Validation goals

- All six profiles are read-only until applied, and change only the previewed available laws and targeted owned priorities. Invalid/stale proposals and foreign settlement targets are rejected; militia and knowledge gates remain authoritative.
- Save/reload retains the chosen laws and local priority; unchanged campaigns retain existing behavior. No additional economic/day scan or save schema structure.
- Same starting settlement and research crew: Knowledge yields exactly 25% more RP in settled cases and actual forecast matches the next simulated research day. Existing local extraction penalties are real.
- Browser council test preserves select/focus across a live day refresh, shows locked Knowledge, applies available laws only, then deliberately applies the unlocked local focus and reloads it. Existing immigration and other policy interactions remain tested.
- This is a draft to review, not a claim that a complete ten-year campaign is yet enjoyable or a reason to merge without approval.

## Local evidence

Four focused tests exercise locked laws, stale previews, per-town and national-only scope, all-owned-town changes, foreign exclusion, save restoration, and the actual 25% deliberate research boost against the same unmodified crew. A paired 360-day campaign at the original 0.4.23 seed/starting state with three rivals and a staffed Fishing Methods project, with no mandate or new priority selected, produced byte-identical pre-restore simulation SHA-256 `ed2b9247681caf389d9b6828a755d3f297aa86fc417f4849053ee7bf7ce27864` in both versions; both archives restored successfully. This establishes unchanged default outcomes for that matched fixture, not a general speed claim. The isolated browser Council fixture passed after exercising the direction preview, locked/available apply, live focus preservation and reload; the styled panel was checked at 480 and 360 px widths without horizontal overflow.
