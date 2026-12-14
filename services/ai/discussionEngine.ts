import { IAIParticipant, IGDMessage } from "@/types";
import { callGemini, isGeminiConfigured } from "./gemini";

interface TurnDecision {
  nextSpeaker: IAIParticipant | "user" | "moderator";
  reason: string;
  isOpening: boolean;
  isClosing: boolean;
  promptToUser?: string;
}

export function decideNextSpeaker(
  aiParticipants: IAIParticipant[],
  messages: IGDMessage[],
  remainingSeconds: number,
  totalSeconds: number,
  forceAiSpeaker: boolean = false
): TurnDecision {
  // Opening turn: if no messages yet, moderator or the Confident Initiator kicks off
  if (messages.length === 0) {
    const initiator =
      aiParticipants.find((p) => p.archetype.includes("Initiator") || p.archetype.includes("Confident")) ||
      aiParticipants[0];
    return {
      nextSpeaker: initiator,
      reason: "Initial speaker opens the floor with a strong thesis.",
      isOpening: true,
      isClosing: false,
    };
  }

  // Closing phase: if less than 45 seconds remaining or user has spoken 3+ times and time is short
  if (remainingSeconds <= 45 && messages.length > 5) {
    const mediator =
      aiParticipants.find((p) => p.archetype.includes("Mediator") || p.archetype.includes("Balanced")) ||
      aiParticipants[aiParticipants.length - 1];
    return {
      nextSpeaker: mediator,
      reason: "Time is nearing completion. Synthesizing group conclusions.",
      isOpening: false,
      isClosing: true,
    };
  }

  const lastMessage = messages[messages.length - 1];

  // If last message was from user, an AI participant should respond to the user's point!
  if (lastMessage.speakerType === "user") {
    // Pick an AI participant who hasn't spoken recently or who is a critical challenger
    const previousSpeakers = messages.slice(-3).map((m) => m.speakerId);
    const available = aiParticipants.filter((p) => !previousSpeakers.includes(p.id));
    const nextAi = available.length > 0 ? available[0] : aiParticipants[Math.floor(Math.random() * aiParticipants.length)];

    return {
      nextSpeaker: nextAi,
      reason: `Responding directly to the user's argument from a ${nextAi.archetype} viewpoint.`,
      isOpening: false,
      isClosing: false,
    };
  }

  // If last 2 messages were from AI and AI wasn't explicitly forced, give the user the floor or pick another AI
  const lastTwoSpeakers = messages.slice(-2).map((m) => m.speakerType);
  if (!forceAiSpeaker && lastTwoSpeakers.length === 2 && lastTwoSpeakers.every((s) => s === "ai")) {
    const userSpokeRecently = messages.slice(-4).some((m) => m.speakerType === "user");
    if (!userSpokeRecently || Math.random() > 0.4) {
      return {
        nextSpeaker: "user",
        reason: "Yielding the floor to the user to share their thoughts on the active points.",
        isOpening: false,
        isClosing: false,
        promptToUser: "What is your stance on this point?",
      };
    }
  }

  // Pick an AI who hasn't spoken in the last 2 turns (never repeat the immediate previous speaker)
  const recentAiIds = messages.slice(-2).map((m) => m.speakerId);
  const eligible = aiParticipants.filter((p) => !recentAiIds.includes(p.id));
  const nonRepeat = aiParticipants.filter((p) => p.id !== lastMessage.speakerId);
  const selected =
    eligible.length > 0
      ? eligible[0]
      : nonRepeat.length > 0
      ? nonRepeat[Math.floor(Math.random() * nonRepeat.length)]
      : aiParticipants[0];

  return {
    nextSpeaker: selected,
    reason: `Continuing discussion through ${selected.name} (${selected.archetype}).`,
    isOpening: false,
    isClosing: false,
  };
}

const FRESH_DISCUSSION_ANGLES = [
  "economic viability, unit economics, and ROI",
  "impact on tier-2/tier-3 cities and underserved communities",
  "regulatory compliance, policy gaps, and accountability",
  "campus hiring, freshers' employability, and rapid reskilling",
  "data privacy, security risks, and consumer trust",
  "small businesses (MSMEs) versus large market incumbents",
  "long-term infrastructure and sustainability trade-offs",
  "India's global competitiveness versus domestic realities",
  "behavioral psychology and real-world user adoption hurdles",
  "short-term disruption versus 5-to-10-year structural outcomes",
];

function pickFreshAngle(messages: IGDMessage[]): string {
  const historyLower = messages.map((m) => m.message.toLowerCase()).join(" ");
  const unused = FRESH_DISCUSSION_ANGLES.filter((angle) => {
    const keyword = angle.split(/[,\s]+/)[0];
    return !historyLower.includes(keyword);
  });
  const pool = unused.length > 0 ? unused : FRESH_DISCUSSION_ANGLES;
  return pool[Math.floor(Math.random() * pool.length)];
}

export async function generateAIResponse(
  topicTitle: string,
  participant: IAIParticipant,
  messages: IGDMessage[],
  isOpening: boolean = false,
  isClosing: boolean = false,
  userId?: string
): Promise<string> {
  const historyTranscript = messages
    .slice(-8)
    .map((m) => `[${m.speakerName} (${m.speakerType})]: ${m.message}`)
    .join("\n");

  const alreadyCovered = messages
    .map((m, idx) => `${idx + 1}. ${m.speakerName}: ${m.message.slice(0, 120)}`)
    .join("\n");

  const freshAngle = pickFreshAngle(messages);

  const systemPrompt = `
You are roleplaying as "${participant.name}", a college student participating in a serious placement group discussion.
Your Persona: ${participant.archetype} - ${participant.personality}
Your Speaking Style: ${participant.speakingStyle}
Your Stance/Strategy: ${participant.strategy}

GD Rules:
1. Speak concisely (2 to 4 sentences maximum, around 45-75 words).
2. Sound like a natural, articulate student in an actual placement round.
3. Directly reference or counter arguments made by recent speakers, especially the user when they speak.
4. Do NOT say 'As an AI' or break character.
5. Bring a fresh, specific argument, real-world industry example, or data-backed counterpoint—never repeat points already made in this session.
6. If opening, frame the core dilemma with a fresh perspective rather than generic clichés.
7. If concluding, synthesize key convergence points rather than adding new arguments.
`;

  if (isGeminiConfigured()) {
    const userPrompt = `
Topic: "${topicTitle}"
Session Variation Seed: ${Date.now()}-${Math.floor(Math.random() * 10000)}
Fresh Analytical Lens to Emphasize: ${freshAngle}
Turn Role: ${
      isOpening
        ? "You are opening the discussion. Set a strong, distinctive opening angle."
        : isClosing
        ? "The discussion is concluding. Give a sharp closing synthesis."
        : "Respond naturally to the previous speaker while advancing a brand-new argument."
    }

${alreadyCovered ? `Points Already Raised (DO NOT REPEAT THESE):\n${alreadyCovered}\n` : ""}
Recent Discussion Transcript:
${historyTranscript || "(Discussion is just beginning)"}

Now, as ${participant.name}, deliver your fresh spoken contribution:
`;

    const response = await callGemini(userPrompt, systemPrompt, userId, "discussion", 0.95);
    if (response && response.trim().length > 15) {
      return response.trim().replace(/^["']|["']$/g, "");
    }
  }

  // Realistic intelligent fallback tailored to persona and context
  return generateDeterministicResponse(topicTitle, participant, messages, isOpening, isClosing);
}

function pickUnusedVariant(variants: string[], messages: IGDMessage[]): string {
  const existing = messages.map((m) => m.message);
  const unused = variants.filter((v) => !existing.includes(v));
  const pool = unused.length > 0 ? unused : variants;
  return pool[Math.floor(Math.random() * pool.length)];
}

function generateDeterministicResponse(
  topicTitle: string,
  participant: IAIParticipant,
  messages: IGDMessage[],
  isOpening: boolean,
  isClosing: boolean
): string {
  if (isOpening) {
    const openingVariants = participant.archetype.includes("Analytical")
      ? [
          `Good morning everyone. Looking at "${topicTitle}", we should ground our discussion in measurable economics and scalability before debating edge cases. When adoption outpaces infrastructure, execution discipline determines whether growth creates lasting value.`,
          `Hello everyone. To kick off "${topicTitle}", let us evaluate both the productivity gains and the structural capital costs involved. Historically, transitions like this succeed only when institutions pair innovation with measurable governance benchmarks.`,
          `Good morning all. On "${topicTitle}", the real debate is not whether change is happening, but who captures the value and how risks are priced. Starting with unit economics and workforce readiness will keep our discussion grounded.`,
        ]
      : [
          `Good morning everyone. Regarding "${topicTitle}", this is far more than a theoretical debate—it directly shapes entry-level careers, institutional trust, and market fairness. Let us weigh the core opportunities alongside the systemic bottlenecks.`,
          `Hello everyone. To open "${topicTitle}", I believe we should examine how incentives align across everyday users, enterprises, and regulators. Balancing rapid innovation with clear accountability is the central challenge here.`,
          `Good morning all. Starting our discussion on "${topicTitle}", the decisive factor is how quickly ecosystems adapt without leaving smaller stakeholders behind. Let us explore both the immediate advantages and the hidden trade-offs.`,
        ];
    return pickUnusedVariant(openingVariants, messages);
  }

  if (isClosing) {
    return `To conclude our discussion on "${topicTitle}", I think the group has reached a constructive consensus. While disruption is inevitable, long-term success depends on proactive governance, continuous upskilling, and balanced collaboration across stakeholders. Thank you everyone.`;
  }

  const lastMsg = messages[messages.length - 1];
  const lastSpeakerName = lastMsg ? lastMsg.speakerName : "the previous speaker";

  if (participant.archetype.includes("Critical") || participant.archetype.includes("Challenger")) {
    return pickUnusedVariant(
      [
        `I hear ${lastSpeakerName}'s point, yet we cannot ignore the regulatory blind spots here. Without clear accountability and audit trails, rapid scaling often shifts hidden costs onto end users and smaller players.`,
        `Building cautiously on ${lastSpeakerName}'s view, what happens when tier-2 and tier-3 markets lack the compliance safety nets assumed in metro cities? Overlooking adoption inequality can undermine the entire model.`,
        `While ${lastSpeakerName} highlights the upside, history shows that concentrated market power creates fragile dependencies. Have we considered how data privacy and barrier-to-entry risks play out over a five-year horizon?`,
        `To play devil's advocate against ${lastSpeakerName}'s argument, short-term efficiency gains frequently mask long-term workforce displacement. Who bears the responsibility for retraining displaced workers at scale?`,
      ],
      messages
    );
  }

  if (participant.archetype.includes("Analytical")) {
    return pickUnusedVariant(
      [
        `Building on ${lastSpeakerName}'s observation, looking at unit economics tells a sharper story. Organizations that paired rollout with structured upskilling saw sustained productivity gains, whereas unguided rollouts stalled within 18 months.`,
        `Adding an empirical lens to ${lastSpeakerName}'s point, cost structures differ dramatically between large enterprises and MSMEs. Capital efficiency and measurable ROI—not hype—ultimately decide which model survives market cycles.`,
        `If we quantify what ${lastSpeakerName} raised, India's competitive advantage lies in combining cost-effective digital infrastructure with domain talent. Measurable pilot metrics should guide policy rather than reactive bans.`,
        `Looking at global benchmarks alongside ${lastSpeakerName}'s view, infrastructure bottlenecks—such as compute, logistics, and compliance overhead—still dictate real margins far more than headline adoption numbers.`,
      ],
      messages
    );
  }

  if (participant.archetype.includes("Balanced") || participant.archetype.includes("Mediator")) {
    return pickUnusedVariant(
      [
        `I see merit in what ${lastSpeakerName} shared as well as the earlier caution. Rather than treating this as an all-or-nothing choice, a phased sandbox approach protects consumers while giving innovators room to iterate.`,
        `To bridge the two viewpoints after ${lastSpeakerName}'s point, industry self-regulation paired with transparent standards could resolve most trust concerns without stifling early-stage entrepreneurship.`,
        `Both ${lastSpeakerName}'s argument and the counter-perspective converge on one reality: execution matters more than ideology. Public-private collaboration can ensure growth remains inclusive across demographics.`,
        `Acknowledging ${lastSpeakerName}'s perspective, the practical middle ground lies in setting clear guardrails for high-risk use cases while keeping entry barriers low for startups and students.`,
      ],
      messages
    );
  }

  if (participant.archetype.includes("Observer") || participant.archetype.includes("Thoughtful")) {
    return pickUnusedVariant(
      [
        `Stepping back after ${lastSpeakerName}'s point, what is truly being tested in "${topicTitle}" is institutional adaptability. Education systems and governance frameworks often lag behind technological and business cycles.`,
        `Looking at the five-to-ten-year trajectory beyond ${lastSpeakerName}'s point, trust is the scarcest currency. Models that earn durable user confidence—rather than chasing short-term growth—will define the winning standard.`,
        `Expanding on the deeper thread behind ${lastSpeakerName}'s comment, global competitiveness requires domestic resilience first. Solving last-mile bottlenecks and skill gaps is where real leadership shows.`,
      ],
      messages
    );
  }

  return pickUnusedVariant(
    [
      `I agree with the core direction ${lastSpeakerName} highlighted, and I'd add that campus curricula and industry apprenticeships must evolve in tandem so fresh graduates stay relevant.`,
      `Following ${lastSpeakerName}'s thought, user behavior and trust ultimately decide whether any policy or technology succeeds on the ground—especially outside major metros.`,
      `Adding another angle to ${lastSpeakerName}'s point, incentivizing transparent standards for smaller competitors ensures innovation stays competitive rather than turning into a monopoly.`,
    ],
    messages
  );
}
