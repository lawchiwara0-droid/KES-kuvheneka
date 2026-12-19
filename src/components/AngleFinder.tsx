import { useState } from 'react';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { Compass, Loader2, Search, FileText, AlertTriangle, CheckCircle2, Copy } from 'lucide-react';

type EvidenceStatus = 'supported_by_material' | 'reporting_required' | 'unsupported_assumption';

interface StoryAngle {
  title: string;
  framing: string;
  whyItMatters: string;
  evidenceStatus: EvidenceStatus;
  evidenceAvailable: string[];
  reportingNeeded: string[];
  questions: string[];
  possibleHeadline: string;
  editorialPriority: 'high' | 'medium' | 'low';
  audienceInterestScore: number;
  distinctivenessScore: number;
  feasibilityScore: number;
  audienceInterestRationale: string;
  competitorDifference: string;
  kuvhenekaContribution: string;
  feasibilityRationale: string;
}

interface ReportingBrief {
  angleTitle: string;
  centralQuestion: string;
  editorialCase: string;
  reportingSteps: string[];
  peopleAndInstitutions: string[];
  questionsToAsk: string[];
  documentsAndEvidence: string[];
  verificationRisks: string[];
  possibleHeadline: string;
  whatNotToClaim: string[];
}

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.8-flash';

function isTemporaryCapacityError(error: unknown): boolean {
  const details = error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : JSON.stringify(error);
  return /\b503\b|UNAVAILABLE|high demand|overloaded|capacity exhausted|MODEL_CAPACITY_EXHAUSTED/i.test(details);
}

function wait(ms: number): Promise<void> {
  return new Promise(resolve => window.setTimeout(resolve, ms));
}

async function generateWithFallback<T>(generate: (model: string) => Promise<T>): Promise<T> {
  try {
    return await generate(PRIMARY_MODEL);
  } catch (primaryError) {
    if (!isTemporaryCapacityError(primaryError)) throw primaryError;

    // One short retry can absorb a brief capacity spike before switching models.
    await wait(1500);
    try {
      return await generate(PRIMARY_MODEL);
    } catch (retryError) {
      if (!isTemporaryCapacityError(retryError)) throw retryError;

      try {
        return await generate(FALLBACK_MODEL);
      } catch (fallbackError) {
        if (isTemporaryCapacityError(fallbackError)) {
          throw new Error('Gemini is temporarily overloaded on both the primary and fallback models. Please try again shortly.');
        }
        throw fallbackError;
      }
    }
  }
}

const statusLabels: Record<EvidenceStatus, { label: string; className: string }> = {
  supported_by_material: {
    label: 'Supported by supplied material',
    className: 'border-emerald-400/40 bg-emerald-500/10 text-emerald-700',
  },
  reporting_required: {
    label: 'Reporting required',
    className: 'border-amber-400/40 bg-amber-500/10 text-amber-800',
  },
  unsupported_assumption: {
    label: 'Unsupported assumption',
    className: 'border-rose-400/40 bg-rose-500/10 text-rose-700',
  },
};

const categories = [
  'Politics & public affairs',
  'Crime & courts',
  'Entertainment & personalities',
  'Business & economy',
  'Football & sport',
  'Jobs & education',
  'Community & human interest',
  'Other',
];

function parseResponse<T>(text: string | undefined): T {
  if (!text?.trim()) throw new Error('The AI returned an empty response. Try again.');
  return JSON.parse(text) as T;
}

function ErrorMessage({ children }: { children: string }) {
  return (
    <div role="alert" className="mt-4 rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-700">
      {children}
    </div>
  );
}

export function AngleFinder({ apiKey }: { apiKey: string }) {
  const [story, setStory] = useState('');
  const [source, setSource] = useState('');
  const [date, setDate] = useState('');
  const [category, setCategory] = useState(categories[0]);
  const [angles, setAngles] = useState<StoryAngle[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [brief, setBrief] = useState<ReportingBrief | null>(null);
  const [busy, setBusy] = useState<'angles' | 'brief' | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const runFinder = async () => {
    if (!story.trim()) return;
    if (!apiKey.trim()) {
      setError('Add your Gemini API key in Channel Settings before using Angle Finder.');
      return;
    }
    setBusy('angles');
    setError('');
    setAngles([]);
    setBrief(null);
    setSelectedIndex(null);
    try {
      const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
      const prompt = [
        'You are a practical Zimbabwean newsroom editor advising a small online publication (Kuvheneka) that serves ordinary Zimbabwean readers. Read the supplied story and find the reporting directions that are genuinely worth pursuing.',
        'Do not summarise the story and do not merely reword its headline. Every angle must grow out of something actually in the supplied material: a claim, a person, a figure, a dispute, a gap or an open question. Do not drift into abstract or academic themes the story does not raise.',
        '',
        'CATEGORY FLEXIBILITY: let the story type decide the approach. Do not force every story into institutional, economic or policy analysis.',
        '- Entertainment and personalities: people, controversy, money, rivalry, public reactions, career moves and unexpected revelations are legitimate drivers. No public-interest justification is needed beyond reader curiosity.',
        '- Crime and courts: what is alleged, what is established, the people affected, procedure and what happens next.',
        '- Politics and public affairs, business: accountability, money, decisions and consequences for ordinary people.',
        '- Sport: people, results, disputes, selection and money in the game.',
        '- Jobs, education, community: practical impact, who is affected, deadlines, how to act, and whether the offer is genuine.',
        '',
        'AUDIENCE INTEREST: prefer the questions an ordinary Zimbabwean reader would actually ask about this story, in plain terms. Sophistication is not audience appeal. Do not equate controversy or clicks with public importance.',
        '',
        'PERSONALITY AND CONTROVERSY: disagreements, rivalries, public reactions and surprising revelations are valid reporting opportunities, but only where the supplied material supports them. Never assume allegations are true.',
        '',
        'EVIDENCE DISCIPLINE (mandatory). Never invent industry trends, public reactions, financial realities, motives, quotes, statistics, people, documents, events or background facts that are not in the supplied material. If a trend or reaction is not in the text, you may only frame it as a question the editor could check. Classify every angle:',
        '- supported_by_material: the supplied text itself contains evidence relevant to this angle (this is NOT independent verification).',
        '- reporting_required: the angle is plausible and worth pursuing but needs interviews, records or corroboration before anything is stated as fact.',
        '- unsupported_assumption: the angle rests on an inference the material does not support. Explain the gap plainly and do not present it as fact.',
        'In evidenceAvailable list only what the supplied text actually contains. Anything else belongs in reportingNeeded.',
        '',
        'NO OUTSIDE LABELS OR BACKGROUND: describe people, parties, factions, roles and history only in the words the supplied material uses. Do not add political labels or affiliations (for example "opposition", "exile", faction names), historical context, motives or comparisons that the material does not state. If background would help, put it in reportingNeeded as something to research, never in framing, whyItMatters or audience rationale as if it were known. Do not describe what Zimbabwean readers "frequently" do or care about as fact; say what they might ask.',
        '',
        'NO INVENTED CAUSATION, PROMINENCE OR AUDIENCE BEHAVIOUR: events that happen at the same time are not cause and effect unless the material says so; say "on the same day as", not "triggered by" or "the premise of". Do not call anyone prominent, influential, high-profile or well-known unless the material establishes it. Do not claim readers are interested, curious or keenly following something; at most say what readers might ask. If the SOURCE is "Not supplied", treat the source as unspecified and do not guess the outlet or author from the content.',
        '',
        'OPINION AND ANALYSIS PIECES: if the material is a column, analysis or social-media thread, treat its assertions as the author\'s opinion, not established fact. Look for angles that check its own checkable claims (counts, dates, figures, quotes, who said what) and for the right of reply of anyone it criticises. Note who the author is and where it was published if the material says. Concrete numbers inside the material, such as view counts, dates or amounts, are often the strongest angle: use them.',
        '',
        'CLASSIFICATION STRICTNESS: use supported_by_material only when the angle can mainly be pursued from facts already in the text. If the main reporting work is checking records, accounts, posts, documents or people outside the text, even to verify figures the text contains, it is reporting_required. If it depends on something the text does not say, it is unsupported_assumption.',
        '',
        'REPORTING FEASIBILITY: judge whether Kuvheneka can realistically pursue the angle with online information, telephone and WhatsApp interviews, public records and official responses. Do not dismiss an interesting angle just because it takes more work; say what the work is and give a lower feasibility score only if it truly cannot be done by a small online newsroom.',
        '',
        'VARIETY AND RESTRAINT: return only as many angles as the material can support, from 1 to 6. Each must be a genuinely different reporting direction, not the same idea in other words. Do NOT manufacture angles to reach a number. A straightforward news or entertainment story is often best told simply: if one or two angles are strong, return one or two, and say so plainly in the first angle\'s framing rather than inflating the story. Do not overcomplicate a story to look clever.',
        '',
        'THIN MATERIAL: if the supplied material is only a headline, a sentence or a short claim, say so in the first angle\'s framing, return one to three angles at most, and make them simple, directly checkable leads (for example: does the person or their management confirm it, what was the previous figure, how are promoters and fans reacting). Do not build elaborate theories, market analyses or industry commentary on a single claim. Name people, institutions, venues, laws or comparison figures only if they appear in the material.',
        '',
        'RANKING: order angles from strongest to weakest using reader interest, distinctiveness and reporting feasibility together. Weak evidence should lower an angle\'s rank. Score audienceInterestScore, distinctivenessScore and feasibilityScore from 1 to 5 and explain each briefly. Do not inflate scores: 5 should be rare. distinctivenessScore reflects what is genuinely different about the proposed reporting, not the mere presence of an unusual number or claim, and an angle that rests on an unverified claim should not score 5 for audience interest. These are editorial estimates from the supplied material only, not audience research, analytics or proof of what other outlets have published. editorialPriority (high, medium or low) must reflect the combined opportunity, not popularity alone.',
        '',
        'KUVHENEKA\'S CONTRIBUTION: state what is different from the supplied coverage and what Kuvheneka could add. Do not claim other outlets have or have not covered something unless the material establishes it; phrase it as something the editor must check.',
        'An angle can be interesting but not publishable; evidence discipline overrides audience appeal.',
        '',
        'For each angle give concrete evidence already present, what further reporting is needed, useful questions, and a possible headline that does not overstate the evidence.',
        '',
        'STORY CATEGORY: ' + category,
        'SOURCE: ' + (source.trim() || 'Not supplied'),
        'DATE: ' + (date.trim() || 'Not supplied'),
        '',
        '--- SUPPLIED STORY / MATERIAL ---',
        story.trim(),
        '--- END MATERIAL ---',
      ].join('\n');

      const response = await generateWithFallback(model => ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            required: ['angles'],
            properties: {
              angles: {
                type: Type.ARRAY,
                minItems: 1,
                maxItems: 6,
                items: {
                  type: Type.OBJECT,
                  required: ['title', 'framing', 'whyItMatters', 'evidenceStatus', 'evidenceAvailable', 'reportingNeeded', 'questions', 'possibleHeadline', 'editorialPriority', 'audienceInterestScore', 'distinctivenessScore', 'feasibilityScore', 'audienceInterestRationale', 'competitorDifference', 'kuvhenekaContribution', 'feasibilityRationale'],
                  properties: {
                    title: { type: Type.STRING },
                    framing: { type: Type.STRING },
                    whyItMatters: { type: Type.STRING },
                    evidenceStatus: { type: Type.STRING, enum: ['supported_by_material', 'reporting_required', 'unsupported_assumption'] },
                    evidenceAvailable: { type: Type.ARRAY, items: { type: Type.STRING } },
                    reportingNeeded: { type: Type.ARRAY, items: { type: Type.STRING } },
                    questions: { type: Type.ARRAY, items: { type: Type.STRING } },
                    possibleHeadline: { type: Type.STRING },
                    editorialPriority: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
                    audienceInterestScore: { type: Type.INTEGER, minimum: 1, maximum: 5 },
                    distinctivenessScore: { type: Type.INTEGER, minimum: 1, maximum: 5 },
                    feasibilityScore: { type: Type.INTEGER, minimum: 1, maximum: 5 },
                    audienceInterestRationale: { type: Type.STRING },
                    competitorDifference: { type: Type.STRING },
                    kuvhenekaContribution: { type: Type.STRING },
                    feasibilityRationale: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      }));
      const parsed = parseResponse<{ angles: StoryAngle[] }>(response.text);
      if (!Array.isArray(parsed.angles) || parsed.angles.length === 0) {
        throw new Error('No usable angles were returned. Try again with more story material.');
      }
      setAngles(parsed.angles);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Angle Finder could not complete the analysis.');
    } finally {
      setBusy(null);
    }
  };

  const developAngle = async (index: number) => {
    const angle = angles[index];
    if (!angle || !apiKey.trim()) return;
    setSelectedIndex(index);
    setBusy('brief');
    setError('');
    setBrief(null);
    try {
      const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
      const prompt = [
        'Turn the selected story angle into a practical newsroom reporting brief for a Zimbabwean online publication.',
        'Do not write the article. Build a reporting plan that an editor can act on.',
        'Use only facts in the supplied material as established facts. Mark all unverified claims and gaps. Do not invent names, contact details, documents, quotes or findings.',
        'Make the plan realistic for a small online newsroom that may need to work through public records, phone/WhatsApp interviews, official responses and credible published sources.',
        'Be specific: who to approach by role or institution, what to ask, which records to seek, and what would confirm or weaken the angle.',
        'Keep the plan proportionate: a simple story needs a short, focused plan, not an investigation. Do not dismiss an angle because it takes effort; state the effort and the realistic route. Do not invent trends, public reactions, financial facts or motives that are not in the material.',
        'If the angle is an unsupported assumption, treat it only as a verification lead: first design checks that could prove or disprove the premise. State clearly that it is not yet a publishable story.',
        '',
        'SELECTED ANGLE:',
        JSON.stringify(angle, null, 2),
        '',
        'SOURCE: ' + (source.trim() || 'Not supplied'),
        'DATE: ' + (date.trim() || 'Not supplied'),
        'CATEGORY: ' + category,
        '',
        '--- ORIGINAL MATERIAL ---',
        story.trim(),
        '--- END MATERIAL ---',
      ].join('\n');

      const response = await generateWithFallback(model => ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            required: ['angleTitle', 'centralQuestion', 'editorialCase', 'reportingSteps', 'peopleAndInstitutions', 'questionsToAsk', 'documentsAndEvidence', 'verificationRisks', 'possibleHeadline', 'whatNotToClaim'],
            properties: {
              angleTitle: { type: Type.STRING },
              centralQuestion: { type: Type.STRING },
              editorialCase: { type: Type.STRING },
              reportingSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
              peopleAndInstitutions: { type: Type.ARRAY, items: { type: Type.STRING } },
              questionsToAsk: { type: Type.ARRAY, items: { type: Type.STRING } },
              documentsAndEvidence: { type: Type.ARRAY, items: { type: Type.STRING } },
              verificationRisks: { type: Type.ARRAY, items: { type: Type.STRING } },
              possibleHeadline: { type: Type.STRING },
              whatNotToClaim: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
        },
      }));
      setBrief(parseResponse<ReportingBrief>(response.text));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not develop the reporting brief.');
    } finally {
      setBusy(null);
    }
  };

  const briefText = brief ? [
    'ANGLE FINDER — REPORTING BRIEF',
    'Angle: ' + brief.angleTitle,
    'Central reporting question: ' + brief.centralQuestion,
    'Why pursue it: ' + brief.editorialCase,
    '',
    'Reporting steps:', ...brief.reportingSteps.map((x, i) => (i + 1) + '. ' + x),
    '',
    'People and institutions to approach:', ...brief.peopleAndInstitutions.map(x => '• ' + x),
    '',
    'Questions to ask:', ...brief.questionsToAsk.map(x => '• ' + x),
    '',
    'Documents and evidence:', ...brief.documentsAndEvidence.map(x => '• ' + x),
    '',
    'Verification risks:', ...brief.verificationRisks.map(x => '• ' + x),
    '',
    'Possible headline: ' + brief.possibleHeadline,
    '',
    'Do not claim:', ...brief.whatNotToClaim.map(x => '• ' + x),
  ].join('\n') : '';

  const copyBrief = async () => {
    if (!briefText) return;
    try {
      await navigator.clipboard.writeText(briefText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard access failed. Select and copy the brief manually.');
    }
  };

  return (
    <section className="space-y-6">
      <div className="rounded-xl border border-[#E2DCCF] bg-[#F7F3EB] p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-amber-800">
              <Compass className="h-5 w-5" />
              <span className="text-xs font-bold uppercase tracking-[0.16em]">Newsroom intelligence</span>
            </div>
            <h2 className="mt-2 font-serif text-2xl font-semibold text-[#1F2937]">Angle Finder</h2>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-[#374151]">
              Don't just repeat the story. Challenge its framing, find other reportable angles, and identify the evidence needed to pursue them.
            </p>
          </div>
          <span className="rounded-full border border-[#D3CBBA] bg-[#F7F3EB] px-3 py-1 text-xs text-[#374151]">Editor-led · AI-assisted</span>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium text-[#1F2937]">
            Story category
            <select value={category} onChange={e => setCategory(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D3CBBA] bg-[#F7F3EB] px-3 text-sm text-[#14213D]">
              {categories.map(item => <option key={item}>{item}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium text-[#1F2937]">
            Source / publication
            <input value={source} onChange={e => setSource(e.target.value)} placeholder="e.g. NewsDay, GZU Facebook page, X post" maxLength={500} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D3CBBA] bg-[#F7F3EB] px-3 text-sm text-[#14213D] placeholder:text-[#4B5563]" />
          </label>
          <label className="text-sm font-medium text-[#1F2937] sm:col-span-2">
            Publication date (if known)
            <input value={date} onChange={e => setDate(e.target.value)} placeholder="e.g. 18 December 2026" maxLength={100} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D3CBBA] bg-[#F7F3EB] px-3 text-sm text-[#14213D] placeholder:text-[#4B5563]" />
          </label>
        </div>

        <label className="mt-4 block text-sm font-medium text-[#1F2937]">
          Paste the story, article, post or notes
          <textarea value={story} onChange={e => setStory(e.target.value)} rows={9} maxLength={25000} placeholder="Paste the full story or the material you want KES to challenge..." className="mt-1.5 w-full resize-y rounded-lg border border-[#D3CBBA] bg-[#F7F3EB] px-4 py-3 text-sm leading-relaxed text-[#14213D] placeholder:text-[#4B5563]" />
          <span className="mt-1 block text-right text-[11px] text-[#4B5563]">{story.length.toLocaleString()} / 25,000 characters</span>
        </label>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={runFinder} disabled={!story.trim() || busy !== null} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-bold text-[#111827] transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50">
            {busy === 'angles' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            {busy === 'angles' ? 'Finding angles…' : 'Find alternative angles'}
          </button>
          <span className="text-xs text-[#4B5563]">Uses the Gemini key saved in Channel Settings.</span>
        </div>
        {error && <ErrorMessage>{error}</ErrorMessage>}
      </div>

      {angles.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-amber-800">The story, re-examined</p>
              <h3 className="mt-1 font-serif text-xl font-semibold text-[#1F2937]">{angles.length} alternative angles</h3>
            </div>
            <p className="text-xs text-[#4B5563]">Ranked editorial estimates, not measured audience data or verified findings.</p>
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {angles.map((angle, index) => {
              const status = statusLabels[angle.evidenceStatus] ?? statusLabels.reporting_required;
              const selected = selectedIndex === index;
              return (
                <article key={index} className={`rounded-xl border bg-[#F7F3EB] p-5 ${selected ? 'border-amber-400/70 ring-1 ring-amber-400/20' : 'border-[#E2DCCF]'}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="font-serif text-lg font-semibold text-[#1F2937]">{index + 1}. {angle.title}</h4>
                      <span className={`mt-2 inline-flex rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${
                        angle.editorialPriority === 'high' ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-700' :
                        angle.editorialPriority === 'medium' ? 'border-amber-400/40 bg-amber-500/10 text-amber-800' :
                        'border-slate-400/40 bg-slate-500/10 text-slate-300'
                      }`}>{angle.editorialPriority} editorial priority</span>
                    </div>
                    <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold ${status.className}`}>{status.label}</span>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-[#1F2937]">{angle.framing}</p>
                  <p className="mt-2 text-xs leading-relaxed text-[#374151]"><strong className="text-[#1F2937]">Why it matters:</strong> {angle.whyItMatters}</p>
                  <div className="mt-4 rounded-lg border border-[#D3CBBA] bg-[#F7F3EB] p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-amber-800">Editorial assessment · AI estimate, not audience data</p>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                      {[
                        ['Reader interest', angle.audienceInterestScore],
                        ['Distinctiveness', angle.distinctivenessScore],
                        ['Practicality', angle.feasibilityScore],
                      ].map(([label, score]) => (
                        <div key={label as string} className="rounded-md bg-white/5 p-2">
                          <p className="text-xl font-bold text-[#14213D]">{score as number}/5</p>
                          <p className="text-[10px] text-[#374151]">{label as string}</p>
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[#1F2937]"><strong className="text-[#14213D]">Why readers may care:</strong> {angle.audienceInterestRationale}</p>
                    <p className="mt-2 text-xs leading-relaxed text-[#1F2937]"><strong className="text-[#14213D]">What may be different:</strong> {angle.competitorDifference}</p>
                    <p className="mt-2 text-xs leading-relaxed text-[#1F2937]"><strong className="text-[#14213D]">Kuvheneka could add:</strong> {angle.kuvhenekaContribution}</p>
                    <p className="mt-2 text-xs leading-relaxed text-[#1F2937]"><strong className="text-[#14213D]">Can we pursue it?</strong> {angle.feasibilityRationale}</p>
                  </div>
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">Evidence in supplied material</p>
                      <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-[#1F2937]">{angle.evidenceAvailable.map((item, i) => <li key={i}>{item}</li>)}</ul>
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wide text-amber-800">What needs reporting</p>
                      <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-[#1F2937]">{angle.reportingNeeded.map((item, i) => <li key={i}>{item}</li>)}</ul>
                    </div>
                  </div>
                  <div className="mt-3 rounded-lg bg-[#F7F3EB] p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-[#374151]">Possible headline</p>
                    <p className="mt-1 text-sm font-semibold text-[#1F2937]">{angle.possibleHeadline}</p>
                  </div>
                  <button type="button" onClick={() => developAngle(index)} disabled={busy !== null} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg border border-amber-400/50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-500/10 disabled:cursor-not-allowed disabled:opacity-40">
                    {busy === 'brief' && selected ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                    Develop reporting brief
                  </button>
                  {angle.evidenceStatus === 'unsupported_assumption' && <p className="mt-2 text-[11px] text-rose-700">This can be developed as a verification lead only. The premise must be tested before it becomes a story.</p>}
                  {angle.questions.length > 0 && <details className="mt-3 text-xs text-[#374151]"><summary className="cursor-pointer font-semibold text-[#1F2937]">Questions to investigate ({angle.questions.length})</summary><ul className="mt-2 list-disc space-y-1 pl-4">{angle.questions.map((q, i) => <li key={i}>{q}</li>)}</ul></details>}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {brief && (
        <section className="rounded-xl border border-emerald-400/30 bg-[#F7F3EB] p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-emerald-700"><CheckCircle2 className="h-4 w-4" /><span className="text-xs font-bold uppercase tracking-[0.14em]">Selected angle developed</span></div>
              <h3 className="mt-2 font-serif text-xl font-semibold text-[#14213D]">{brief.angleTitle}</h3>
            </div>
            <button type="button" onClick={copyBrief} className="inline-flex items-center gap-2 rounded-lg border border-[#D3CBBA] px-3 py-2 text-xs font-semibold text-[#1F2937] hover:bg-white/5"><Copy className="h-3.5 w-3.5" />{copied ? 'Copied' : 'Copy reporting brief'}</button>
          </div>
          <div className="mt-5 rounded-lg border border-emerald-400/20 bg-emerald-500/5 p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">Central reporting question</p>
            <p className="mt-1 text-base font-semibold text-[#14213D]">{brief.centralQuestion}</p>
            <p className="mt-2 text-sm leading-relaxed text-[#1F2937]">{brief.editorialCase}</p>
          </div>
          <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
            {[
              ['Reporting steps', brief.reportingSteps],
              ['People and institutions to approach', brief.peopleAndInstitutions],
              ['Questions to ask', brief.questionsToAsk],
              ['Documents and evidence to seek', brief.documentsAndEvidence],
              ['Verification risks', brief.verificationRisks],
              ['Claims to avoid', brief.whatNotToClaim],
            ].map(([heading, items]) => (
              <div key={heading as string} className="rounded-lg border border-[#E2DCCF] bg-[#F7F3EB] p-4">
                <h4 className="text-sm font-semibold text-[#1F2937]">{heading as string}</h4>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[#1F2937]">{(items as string[]).map((item, i) => <li key={i}>{item}</li>)}</ul>
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-lg bg-[#F7F3EB] p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-amber-800">Possible headline — not publication-ready</p>
            <p className="mt-1 font-semibold text-[#14213D]">{brief.possibleHeadline}</p>
          </div>
        </section>
      )}

      <div className="flex items-start gap-2 rounded-lg border border-amber-400/20 bg-amber-500/5 p-3 text-xs leading-relaxed text-[#374151]">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
        Angle Finder proposes reporting leads. It does not search the web, contact sources, verify claims or establish truth. The editor must do those things before publication.
      </div>
    </section>
  );
}
