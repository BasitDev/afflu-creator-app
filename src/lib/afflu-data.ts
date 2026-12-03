import type { SupabaseClient } from '@supabase/supabase-js';

export type AccountRole = 'creator' | 'brand' | 'admin';
export type ApplicationStatus = 'pending' | 'accepted' | 'rejected';
export type CampaignStatus = 'draft' | 'published' | 'closed';

export type CreatorAccount = {
  userId: string;
  role: AccountRole;
  fullName: string | null;
  creatorId: string | null;
  instagram: string | null;
  tiktok: string | null;
};

export type Campaign = {
  id: string;
  brandId: string;
  brandName: string;
  title: string;
  description: string | null;
  productName: string;
  imageUrl: string | null;
  productValue: number | null;
  giftQuantity: number;
  cpaType: 'percentage' | 'fixed';
  cpaValue: number;
  brief: string | null;
  requirements: string | null;
  applicationDeadline: string | null;
  publicationDeadline: string | null;
  status: CampaignStatus;
};

export type CreatorApplication = {
  id: string;
  campaignId: string;
  creatorId: string;
  status: ApplicationStatus;
  appliedAt: string;
  reviewedAt: string | null;
  campaign: Campaign | null;
};

export type CreatorSnapshot = {
  campaigns: Campaign[];
  applications: CreatorApplication[];
};

export class AffluDataError extends Error {
  readonly code: string | null;
  constructor(message: string, code: string | null = null) {
    super(message);
    this.name = 'AffluDataError';
    this.code = code;
  }
}

type Row = Record<string, unknown>;

function object(value: unknown): Row | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Row
    : null;
}

function relation(value: unknown): Row | null {
  if (Array.isArray(value)) return value.length === 1 ? object(value[0]) : null;
  return object(value);
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function number(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function requiredText(value: unknown): string {
  const result = text(value);
  if (result === null) throw new AffluDataError('Some campaign data is unavailable. Please refresh.');
  return result;
}

export function mapCampaign(value: unknown): Campaign {
  const row = object(value);
  if (!row) throw new AffluDataError('The campaign could not be loaded. Please refresh.');
  const brand = relation(row.brand);
  const cpaValue = number(row.cpa_value);
  const giftQuantity = number(row.gift_quantity);
  const status = row.status;
  const cpaType = row.cpa_type;
  if (
    cpaValue === null || cpaValue < 0 || giftQuantity === null || giftQuantity <= 0 ||
    (cpaType !== 'percentage' && cpaType !== 'fixed') ||
    (status !== 'draft' && status !== 'published' && status !== 'closed')
  ) throw new AffluDataError('Some campaign details could not be read. Please refresh.');
  return {
    id: requiredText(row.id),
    brandId: requiredText(row.brand_id),
    brandName: text(brand?.name) ?? 'Brand',
    title: requiredText(row.title),
    description: text(row.description),
    productName: requiredText(row.product_name),
    imageUrl: text(row.product_image_url),
    productValue: number(row.product_value),
    giftQuantity,
    cpaType,
    cpaValue,
    brief: text(row.brief),
    requirements: text(row.requirements),
    applicationDeadline: text(row.application_deadline),
    publicationDeadline: text(row.publication_deadline),
    status,
  };
}

export function mapApplication(value: unknown): CreatorApplication {
  const row = object(value);
  if (!row) throw new AffluDataError('An application could not be loaded. Please refresh.');
  const status = row.status;
  if (status !== 'pending' && status !== 'accepted' && status !== 'rejected') {
    throw new AffluDataError('An application has an unsupported status. Please refresh.');
  }
  const campaign = relation(row.campaign);
  return {
    id: requiredText(row.id),
    campaignId: requiredText(row.campaign_id),
    creatorId: requiredText(row.creator_id),
    status,
    appliedAt: requiredText(row.applied_at),
    reviewedAt: text(row.reviewed_at),
    campaign: campaign ? mapCampaign(campaign) : null,
  };
}

export function utcDate(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function campaignIsOpen(campaign: Campaign, today = utcDate()): boolean {
  return campaign.status === 'published' &&
    (campaign.applicationDeadline === null || campaign.applicationDeadline >= today);
}

export function euro(value: number | null): string {
  if (value === null) return 'Not specified';
  return `€${value.toFixed(2).replace(/\.00$/, '')}`;
}

export function commission(campaign: Campaign): string {
  return campaign.cpaType === 'percentage'
    ? `${campaign.cpaValue.toFixed(2).replace(/\.?0+$/, '')}% CPA`
    : `${euro(campaign.cpaValue)} per sale`;
}

export function applicationLabel(status: ApplicationStatus): string {
  if (status === 'accepted') return 'Accepted';
  if (status === 'rejected') return 'Not selected';
  return 'Pending brand approval';
}

export function mergeApplication(
  existing: CreatorApplication[], next: CreatorApplication, creatorId: string,
): CreatorApplication[] {
  if (next.creatorId !== creatorId) return existing.filter((item) => item.creatorId === creatorId);
  return [next, ...existing.filter((item) => item.creatorId === creatorId && item.id !== next.id && item.campaignId !== next.campaignId)]
    .sort((a, b) => b.appliedAt.localeCompare(a.appliedAt));
}

export function readableError(error: unknown, fallback: string): string {
  if (error instanceof AffluDataError) return error.message;
  const details = object(error);
  if (details?.code === '42501') return 'Access is not ready for this account. Please finish the Afflu database setup and try again.';
  if (details?.code === 'PGRST200' || details?.code === 'PGRST205') return 'The Afflu database setup needs to be completed. Please try again after setup.';
  return fallback;
}

function databaseError(error: unknown, fallback: string): AffluDataError {
  const details = object(error);
  return new AffluDataError(readableError(error, fallback), text(details?.code));
}

const CAMPAIGN_FIELDS = `
  id, brand_id, title, description, product_name, product_image_url,
  product_value, gift_quantity, cpa_type, cpa_value, brief, requirements,
  application_deadline, publication_deadline, status,
  brand:brands!campaigns_brand_id_fkey(id,name)
`;

const APPLICATION_FIELDS = `
  id, campaign_id, creator_id, status, applied_at, reviewed_at,
  campaign:campaigns!applications_campaign_id_fkey(${CAMPAIGN_FIELDS})
`;

export async function fetchAccount(
  client: SupabaseClient, userId: string, signal: AbortSignal,
): Promise<CreatorAccount> {
  const profileResult = await client.from('profiles')
    .select('id,role,full_name').eq('id', userId).maybeSingle().abortSignal(signal);
  if (profileResult.error) throw databaseError(profileResult.error, 'Your profile could not be loaded. Check your connection and try again.');
  const profile = object(profileResult.data);
  if (!profile || profile.id !== userId) throw new AffluDataError('Your profile is not ready yet. Please contact Afflu support.');
  const role = profile.role;
  if (role !== 'creator' && role !== 'brand' && role !== 'admin') throw new AffluDataError('This account does not have a supported role.');
  const account: CreatorAccount = {
    userId, role, fullName: text(profile.full_name), creatorId: null, instagram: null, tiktok: null,
  };
  if (role !== 'creator') return account;
  const creatorResult = await client.from('creators')
    .select('id,user_id,instagram_handle,tiktok_handle')
    .eq('user_id', userId).maybeSingle().abortSignal(signal);
  if (creatorResult.error) throw databaseError(creatorResult.error, 'Your creator profile could not be loaded. Please try again.');
  const creator = object(creatorResult.data);
  if (!creator || creator.user_id !== userId || !text(creator.id)) throw new AffluDataError('Your creator profile is not ready yet. Please contact Afflu support.');
  return {
    ...account, creatorId: requiredText(creator.id),
    instagram: text(creator.instagram_handle), tiktok: text(creator.tiktok_handle),
  };
}

export async function fetchSnapshot(
  client: SupabaseClient, creatorId: string, signal: AbortSignal,
): Promise<CreatorSnapshot> {
  const [campaignResult, applicationResult] = await Promise.all([
    client.from('campaigns').select(CAMPAIGN_FIELDS)
      .eq('status', 'published')
      .or(`application_deadline.is.null,application_deadline.gte.${utcDate()}`)
      .order('created_at', { ascending: false }).abortSignal(signal),
    client.from('applications').select(APPLICATION_FIELDS)
      .eq('creator_id', creatorId).order('applied_at', { ascending: false }).abortSignal(signal),
  ]);
  if (campaignResult.error) throw databaseError(campaignResult.error, 'Available gifts could not be refreshed. Check your connection and try again.');
  if (applicationResult.error) throw databaseError(applicationResult.error, 'Your applications could not be refreshed. Check your connection and try again.');
  const applications = (applicationResult.data ?? []).map(mapApplication);
  if (applications.some((item) => item.creatorId !== creatorId)) {
    throw new AffluDataError('Your applications could not be verified. Please sign out and try again.');
  }
  return {
    campaigns: (campaignResult.data ?? []).map(mapCampaign).filter((item) => campaignIsOpen(item)),
    applications,
  };
}

export async function sendApplication(
  client: SupabaseClient, creatorId: string, campaignId: string, signal: AbortSignal,
): Promise<CreatorApplication> {
  const result = await client.from('applications')
    .insert({ campaign_id: campaignId, creator_id: creatorId })
    .select(APPLICATION_FIELDS).single().abortSignal(signal);
  if (!result.error && result.data) {
    const application = mapApplication(result.data);
    if (application.creatorId !== creatorId || application.campaignId !== campaignId) {
      throw new AffluDataError('The saved application could not be verified. Please refresh your activations.');
    }
    return application;
  }
  if (signal.aborted) throw new AffluDataError('Request cancelled.');
  // A lost response can follow a successful insert. The unique database key
  // prevents duplicates; read this exact creator/campaign pair before retrying.
  const existing = await client.from('applications').select(APPLICATION_FIELDS)
    .eq('creator_id', creatorId).eq('campaign_id', campaignId).maybeSingle().abortSignal(signal);
  if (!existing.error && existing.data) {
    const application = mapApplication(existing.data);
    if (application.creatorId === creatorId && application.campaignId === campaignId) return application;
  }
  if (object(result.error)?.code === '42501') {
    throw new AffluDataError('This gift is no longer available for applications, or your account is not ready. Refresh and try again.');
  }
  throw databaseError(result.error, 'We could not confirm your application. Refresh Activations before trying again.');
}
