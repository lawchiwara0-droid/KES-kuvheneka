import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  REFINEMENT_DIRECTIVES,
  SCREENING_MODEL,
  buildScreeningPrompts,
  normalizeWhatsAppPost,
  resolveVerificationResult,
  type AuditResponse,
} from '../shared/editorialScreening';
import type {
  CategoryId,
  PublicationTypeId,
  RefineAction,
  SlotId,
  VerificationResult,
} from '../types/editorial';

function formatBrowserGeminiError(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message?: unknown }).message ?? '');
    if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
      return 'The locally saved Gemini API Key appears invalid or lacks permission. Please verify it in Channel Settings.';
    }
    if (msg.includes('RESOURCE_EXHAUSTED')) {
      return 'Gemini API rate limit reached on your local API key. Please wait a moment or run Offline Check.';
    }
    return msg || 'Browser Gemini API call failed.';
  }
  return 'Browser Gemini API call failed.';
}

export async function runBrowserGeminiScreening(params: {
  apiKey: string;
  profileName: string;
  publicationType: PublicationTypeId;
  category: CategoryId;
  isPaid: boolean;
  selectedSlotId: SlotId;
  customSlotLabel?: string;
  footerSignature: string;
  source: string;
  rawContent: string;
}): Promise<VerificationResult> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey.trim() });
  const { systemInstruction, userPrompt } = buildScreeningPrompts({
    profileName: params.profileName,
    publicationType: params.publicationType,
    category: params.category,
    isPaid: params.isPaid,
    selectedSlotId: params.selectedSlotId,
    customSlotLabel: params.customSlotLabel,
    footerSignature: params.footerSignature,
    source: params.source,
    rawContent: params.rawContent,
  });

  try {
    const response = await ai.models.generateContent({
      model: SCREENING_MODEL,
      contents: userPrompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          required: [
            'status',
            'statusSummary',
            'scamRiskScore',
            'scamRiskReason',
            'scamRedFlags',
            'recommendedSlotId',
            'recommendedSlotReason',
            'detectedAsPromotional',
            'promotionalReason',
            'editorialFlags',
            'requiredFieldsCheck',
            'factCheckChecklist',
            'formattedPost',
          ],
          properties: {
            status: {
              type: Type.STRING,
              enum: ['pass', 'warning', 'missing_info'],
            },
            statusSummary: { type: Type.STRING },
            scamRiskScore: {
              type: Type.STRING,
              enum: ['low_risk', 'verify_source', 'high_scam_alert'],
            },
            scamRiskReason: { type: Type.STRING },
            scamRedFlags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            recommendedSlotId: {
              type: Type.STRING,
              enum: ['morning', 'midday', 'evening', 'adverts'],
            },
            recommendedSlotReason: { type: Type.STRING },
            detectedAsPromotional: { type: Type.BOOLEAN },
            promotionalReason: { type: Type.STRING },
            editorialFlags: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                required: ['severity', 'label', 'detail'],
                properties: {
                  severity: {
                    type: Type.STRING,
                    enum: ['critical', 'warning', 'info'],
                  },
                  label: { type: Type.STRING },
                  detail: { type: Type.STRING },
                },
              },
            },
            requiredFieldsCheck: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                required: ['field', 'present', 'valueOrNote'],
                properties: {
                  field: { type: Type.STRING },
                  present: { type: Type.BOOLEAN },
                  valueOrNote: { type: Type.STRING },
                },
              },
            },
            factCheckChecklist: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                required: ['claim', 'category'],
                properties: {
                  claim: { type: Type.STRING },
                  category: {
                    type: Type.STRING,
                    enum: ['date', 'figure', 'name', 'location', 'contact', 'other'],
                  },
                },
              },
            },
            formattedPost: { type: Type.STRING },
          },
        },
      },
    });

    const rawText = response.text?.trim();
    if (!rawText) {
      throw new Error('Gemini returned an empty response. Please try again.');
    }

    const parsed = JSON.parse(rawText) as AuditResponse;
    return resolveVerificationResult(parsed, {
      publicationType: params.publicationType,
      category: params.category,
      isPaid: params.isPaid,
      selectedSlotId: params.selectedSlotId,
      source: params.source,
      footerSignature: params.footerSignature,
      engineMode: 'browser_gemini',
    });
  } catch (err: unknown) {
    throw new Error(formatBrowserGeminiError(err));
  }
}

export async function runBrowserGeminiRefinement(params: {
  apiKey: string;
  draftText: string;
  action: RefineAction;
  isAdvert: boolean;
  source: string;
  category: CategoryId;
  finalSlotId: SlotId;
  footerSignature: string;
}): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey.trim() });

  const systemInstruction = [
    'You are the Kuvheneka Desk Editor Co-Pilot.',
    'Edit ONLY according to the requested refinement while strictly preserving WhatsApp-native formatting (*bold*, _italic_, clean • bullets, no Markdown # headings, no **double asterisks**, no [text](url) links).',
    'Never invent new dates, prices, phone numbers, emails, or organizations.',
    'Return JSON with a single string property `refinedPost`.',
  ].join('\n');

  try {
    const response = await ai.models.generateContent({
      model: SCREENING_MODEL,
      contents: [
        `Refinement Requested: ${REFINEMENT_DIRECTIVES[params.action]}`,
        '',
        '--- CURRENT WHATSAPP DRAFT ---',
        params.draftText,
        '--- END DRAFT ---',
      ].join('\n'),
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          required: ['refinedPost'],
          properties: {
            refinedPost: {
              type: Type.STRING,
              description: 'Refined WhatsApp-formatted post text.',
            },
          },
        },
      },
    });

    const rawText = response.text?.trim();
    if (!rawText) {
      throw new Error('Gemini returned an empty refinement.');
    }

    const parsed = JSON.parse(rawText) as { refinedPost?: string };
    return normalizeWhatsAppPost(parsed.refinedPost ?? params.draftText, {
      isAdvert: params.isAdvert,
      category: params.category,
      finalSlotId: params.finalSlotId,
      source: params.source,
      footerSignature: params.footerSignature,
    });
  } catch (err: unknown) {
    throw new Error(formatBrowserGeminiError(err));
  }
}
