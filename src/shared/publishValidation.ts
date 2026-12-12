import type {
  DestinationType,
  EditorSignOff,
  HumanChecklistEntry,
  PublicationTypeId,
} from '../types/editorial';

export interface AuthorizedDestinationProfile {
  id: string;
  name: string;
  destinationType: DestinationType;
  destination: string;
}

export interface PublishValidationInput {
  draftText: string;
  publicationType: PublicationTypeId;
  checklist: HumanChecklistEntry[];
  editorSignOff?: EditorSignOff;
  destinationConfirmed: boolean;
  targetProfileId: string;
  targetDestination: string;
  authorizedProfiles: AuthorizedDestinationProfile[];
}

export interface PublishValidationResult {
  valid: boolean;
  verifiedCount: number;
  totalChecklistCount: number;
  hasConfirmPlaceholders: boolean;
  missingEvidenceCount: number;
  uncheckedCount: number;
  missingEditorSignOff: boolean;
  destinationAuthorized: boolean;
  errors: string[];
}

export const CONFIRM_PLACEHOLDER_PATTERN = /\[CONFIRM BEFORE PUBLISHING\]/i;
export const WHATSAPP_CHANNEL_JID_PATTERN = /^[A-Za-z0-9._+-]+@newsletter$/;

export function isChecklistEntryVerified(entry: HumanChecklistEntry): boolean {
  return Boolean(
    entry &&
      entry.checked === true &&
      typeof entry.evidenceNote === 'string' &&
      entry.evidenceNote.trim().length > 0,
  );
}

export function validateBeforePublish(
  input: PublishValidationInput,
): PublishValidationResult {
  const errors: string[] = [];
  const draft = typeof input.draftText === 'string' ? input.draftText.trim() : '';

  if (!draft) {
    errors.push('Draft text is empty.');
  }

  const hasConfirmPlaceholders = CONFIRM_PLACEHOLDER_PATTERN.test(draft);
  if (hasConfirmPlaceholders) {
    errors.push(
      'Resolve or remove all [CONFIRM BEFORE PUBLISHING] placeholders before publishing.',
    );
  }

  const checklist = Array.isArray(input.checklist) ? input.checklist : [];
  const totalChecklistCount = checklist.length;
  let verifiedCount = 0;
  let uncheckedCount = 0;
  let missingEvidenceCount = 0;

  for (const item of checklist) {
    const checked = item?.checked === true;
    const hasNote =
      typeof item?.evidenceNote === 'string' && item.evidenceNote.trim().length > 0;
    if (checked && hasNote) {
      verifiedCount += 1;
    } else {
      if (!checked) uncheckedCount += 1;
      if (!hasNote) missingEvidenceCount += 1;
    }
  }

  if (totalChecklistCount === 0) {
    errors.push('Run the Editorial Agent and complete at least one human verification item.');
  } else if (verifiedCount < totalChecklistCount) {
    errors.push(
      `Editorial Verification incomplete (${verifiedCount}/${totalChecklistCount} verified). Every item needs both a human checkmark and an evidence/source note.`,
    );
  }

  const requiresSignOff = input.publicationType === 'news_article';
  const signOffConfirmed =
    input.editorSignOff?.confirmed === true &&
    typeof input.editorSignOff?.note === 'string' &&
    input.editorSignOff.note.trim().length > 0;
  const missingEditorSignOff = requiresSignOff && !signOffConfirmed;

  if (missingEditorSignOff) {
    errors.push(
      'News Article publication requires explicit Editor Sign-Off and corroboration note.',
    );
  }

  if (input.destinationConfirmed !== true) {
    errors.push('Editor must explicitly confirm the target destination channel before release.');
  }

  const normalizedProfileId =
    typeof input.targetProfileId === 'string' ? input.targetProfileId.trim() : '';
  const normalizedDest =
    typeof input.targetDestination === 'string' ? input.targetDestination.trim() : '';

  const matchedProfile = input.authorizedProfiles.find(
    (p) =>
      p.id === normalizedProfileId &&
      p.destination.trim() === normalizedDest,
  );

  let destinationAuthorized = Boolean(matchedProfile);
  if (matchedProfile?.destinationType === 'whatsapp_channel') {
    if (!WHATSAPP_CHANNEL_JID_PATTERN.test(matchedProfile.destination.trim())) {
      destinationAuthorized = false;
      errors.push(
        'Authorized WhatsApp Channel destination must be a valid @newsletter Channel JID (arbitrary user or group JIDs are blocked).',
      );
    }
  }

  if (!matchedProfile) {
    errors.push(
      'Target destination does not match an authorized saved channel profile.',
    );
  }

  return {
    valid: errors.length === 0,
    verifiedCount,
    totalChecklistCount,
    hasConfirmPlaceholders,
    missingEvidenceCount,
    uncheckedCount,
    missingEditorSignOff,
    destinationAuthorized,
    errors,
  };
}
