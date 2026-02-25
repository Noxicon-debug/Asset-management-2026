import { createSign } from 'crypto';
import { BookingExternalProvider } from '@/lib/booking-types';

type ExternalEventAttendee = {
  name?: string | null;
  email: string;
};

export type ExternalEventInput = {
  title: string;
  description?: string | null;
  startDate: Date;
  endDate: Date;
  attendees?: ExternalEventAttendee[];
};

export type ExternalEventResult = {
  eventId: string;
  joinUrl: string | null;
  webUrl: string | null;
};

export type ExternalEventDelta = {
  provider: BookingExternalProvider;
  eventId: string;
  cancelled: boolean;
  startDate: Date | null;
  endDate: Date | null;
  attendees: ExternalEventAttendee[];
  joinUrl: string | null;
  webUrl: string | null;
};

type ProviderSyncResult = {
  deltas: ExternalEventDelta[];
  cursor: string | null;
  syncedAt: Date;
};

const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';
const MS_GRAPH_SCOPE = 'https://graph.microsoft.com/.default';
const MS_TOKEN_ENDPOINT_TEMPLATE = 'https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token';

let googleTokenCache: { token: string; expiresAt: number } | null = null;
let microsoftTokenCache: { token: string; expiresAt: number } | null = null;

const toBase64Url = (input: string) =>
  Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

const parseMaybeDate = (input: unknown): Date | null => {
  if (typeof input !== 'string') return null;
  const dt = new Date(input);
  return Number.isNaN(dt.getTime()) ? null : dt;
};

const assertFetchOk = async (response: Response, context: string) => {
  if (response.ok) return;
  const body = await response.text();
  throw new Error(`${context} failed (${response.status}): ${body.slice(0, 600)}`);
};

const hasGoogleCredentials = () =>
  !!(
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL &&
    process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY &&
    process.env.GOOGLE_CALENDAR_ID
  );

const hasMicrosoftCredentials = () =>
  !!(
    process.env.MS_TENANT_ID &&
    process.env.MS_CLIENT_ID &&
    process.env.MS_CLIENT_SECRET &&
    process.env.MS_ORGANIZER_USER_ID
  );

export const providerCredentialsAvailable = (provider: BookingExternalProvider) => {
  if (provider === 'google') return hasGoogleCredentials();
  return hasMicrosoftCredentials();
};

const getGoogleAccessToken = async () => {
  if (googleTokenCache && googleTokenCache.expiresAt > Date.now() + 30_000) {
    return googleTokenCache.token;
  }

  if (!hasGoogleCredentials()) {
    throw new Error('Google Calendar credentials are not configured');
  }

  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL as string;
  const privateKey = (process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY as string).replace(
    /\\n/g,
    '\n'
  );

  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: clientEmail,
    scope: GOOGLE_CALENDAR_SCOPE,
    aud: GOOGLE_TOKEN_ENDPOINT,
    exp: now + 3600,
    iat: now,
  };

  const headerEncoded = toBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payloadEncoded = toBase64Url(JSON.stringify(payload));
  const signingInput = `${headerEncoded}.${payloadEncoded}`;

  const signer = createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(privateKey).toString('base64url');

  const assertion = `${signingInput}.${signature}`;
  const form = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  await assertFetchOk(response, 'Google auth');

  const body = (await response.json()) as { access_token: string; expires_in: number };
  googleTokenCache = {
    token: body.access_token,
    expiresAt: Date.now() + Math.max(30, body.expires_in - 30) * 1000,
  };
  return body.access_token;
};

const getMicrosoftAccessToken = async () => {
  if (microsoftTokenCache && microsoftTokenCache.expiresAt > Date.now() + 30_000) {
    return microsoftTokenCache.token;
  }

  if (!hasMicrosoftCredentials()) {
    throw new Error('Microsoft Teams credentials are not configured');
  }

  const tokenUrl = MS_TOKEN_ENDPOINT_TEMPLATE.replace(
    '{tenant}',
    process.env.MS_TENANT_ID as string
  );
  const form = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: process.env.MS_CLIENT_ID as string,
    client_secret: process.env.MS_CLIENT_SECRET as string,
    scope: MS_GRAPH_SCOPE,
  });
  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  await assertFetchOk(response, 'Microsoft auth');

  const body = (await response.json()) as { access_token: string; expires_in: number };
  microsoftTokenCache = {
    token: body.access_token,
    expiresAt: Date.now() + Math.max(30, body.expires_in - 30) * 1000,
  };
  return body.access_token;
};

const toGoogleEventPayload = (input: ExternalEventInput) => ({
  summary: input.title,
  description: input.description || '',
  start: { dateTime: input.startDate.toISOString() },
  end: { dateTime: input.endDate.toISOString() },
  attendees: (input.attendees || []).map((attendee) => ({
    email: attendee.email,
    displayName: attendee.name || undefined,
  })),
  conferenceData: {
    createRequest: {
      requestId: `booking-${Date.now()}`,
      conferenceSolutionKey: { type: 'hangoutsMeet' },
    },
  },
});

const toMicrosoftEventPayload = (input: ExternalEventInput) => ({
  subject: input.title,
  body: {
    contentType: 'HTML',
    content: input.description || '',
  },
  start: {
    dateTime: input.startDate.toISOString(),
    timeZone: 'UTC',
  },
  end: {
    dateTime: input.endDate.toISOString(),
    timeZone: 'UTC',
  },
  attendees: (input.attendees || []).map((attendee) => ({
    emailAddress: {
      address: attendee.email,
      name: attendee.name || attendee.email,
    },
    type: 'required',
  })),
  isOnlineMeeting: true,
  onlineMeetingProvider: 'teamsForBusiness',
});

const createOrUpdateGoogleEvent = async (
  input: ExternalEventInput,
  eventId?: string | null
): Promise<ExternalEventResult> => {
  const token = await getGoogleAccessToken();
  const calendarId = encodeURIComponent(process.env.GOOGLE_CALENDAR_ID as string);
  const endpoint = eventId
    ? `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(eventId)}?conferenceDataVersion=1`
    : `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events?conferenceDataVersion=1`;

  const response = await fetch(endpoint, {
    method: eventId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(toGoogleEventPayload(input)),
  });
  await assertFetchOk(response, 'Google event upsert');

  const body = (await response.json()) as {
    id: string;
    htmlLink?: string;
    hangoutLink?: string;
    conferenceData?: { entryPoints?: Array<{ uri?: string }> };
  };
  const joinUrl =
    body.hangoutLink ||
    body.conferenceData?.entryPoints?.find((entry) => typeof entry.uri === 'string')?.uri ||
    null;

  return {
    eventId: body.id,
    joinUrl,
    webUrl: body.htmlLink || null,
  };
};

const createOrUpdateMicrosoftEvent = async (
  input: ExternalEventInput,
  eventId?: string | null
): Promise<ExternalEventResult> => {
  const token = await getMicrosoftAccessToken();
  const organizerId = encodeURIComponent(process.env.MS_ORGANIZER_USER_ID as string);
  const endpoint = eventId
    ? `https://graph.microsoft.com/v1.0/users/${organizerId}/events/${encodeURIComponent(eventId)}`
    : `https://graph.microsoft.com/v1.0/users/${organizerId}/events`;

  const response = await fetch(endpoint, {
    method: eventId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(toMicrosoftEventPayload(input)),
  });
  await assertFetchOk(response, 'Microsoft event upsert');

  let body: {
    id: string;
    webLink?: string;
    onlineMeeting?: { joinUrl?: string };
  };

  if (eventId) {
    const getResponse = await fetch(endpoint, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    await assertFetchOk(getResponse, 'Microsoft event read');
    body = await getResponse.json();
  } else {
    body = await response.json();
  }

  return {
    eventId: body.id,
    joinUrl: body.onlineMeeting?.joinUrl || null,
    webUrl: body.webLink || null,
  };
};

export const upsertProviderEvent = async (
  provider: BookingExternalProvider,
  input: ExternalEventInput,
  eventId?: string | null
) => {
  if (provider === 'google') {
    return createOrUpdateGoogleEvent(input, eventId);
  }
  return createOrUpdateMicrosoftEvent(input, eventId);
};

const deleteGoogleEvent = async (eventId: string) => {
  const token = await getGoogleAccessToken();
  const calendarId = encodeURIComponent(process.env.GOOGLE_CALENDAR_ID as string);
  const endpoint = `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(eventId)}`;
  const response = await fetch(endpoint, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!(response.ok || response.status === 404)) {
    await assertFetchOk(response, 'Google event delete');
  }
};

const deleteMicrosoftEvent = async (eventId: string) => {
  const token = await getMicrosoftAccessToken();
  const organizerId = encodeURIComponent(process.env.MS_ORGANIZER_USER_ID as string);
  const endpoint = `https://graph.microsoft.com/v1.0/users/${organizerId}/events/${encodeURIComponent(eventId)}`;
  const response = await fetch(endpoint, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!(response.ok || response.status === 404)) {
    await assertFetchOk(response, 'Microsoft event delete');
  }
};

export const deleteProviderEvent = async (
  provider: BookingExternalProvider,
  eventId: string
) => {
  if (provider === 'google') return deleteGoogleEvent(eventId);
  return deleteMicrosoftEvent(eventId);
};

const syncGoogleEvents = async (cursor: string | null, since: Date): Promise<ProviderSyncResult> => {
  const token = await getGoogleAccessToken();
  const calendarId = encodeURIComponent(process.env.GOOGLE_CALENDAR_ID as string);
  const url = new URL(`https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events`);
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('showDeleted', 'true');
  if (cursor) {
    url.searchParams.set('syncToken', cursor);
  } else {
    url.searchParams.set('updatedMin', since.toISOString());
  }

  const response = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });

  // sync token expired; restart with updatedMin
  if (response.status === 410) {
    return syncGoogleEvents(null, since);
  }
  await assertFetchOk(response, 'Google sync');

  const body = (await response.json()) as {
    nextSyncToken?: string;
    items?: Array<{
      id: string;
      status?: string;
      start?: { dateTime?: string };
      end?: { dateTime?: string };
      attendees?: Array<{ email?: string; displayName?: string }>;
      htmlLink?: string;
      hangoutLink?: string;
      conferenceData?: { entryPoints?: Array<{ uri?: string }> };
    }>;
  };

  const deltas: ExternalEventDelta[] = (body.items || []).map((item) => ({
    provider: 'google',
    eventId: item.id,
    cancelled: item.status === 'cancelled',
    startDate: parseMaybeDate(item.start?.dateTime),
    endDate: parseMaybeDate(item.end?.dateTime),
    attendees: (item.attendees || [])
      .filter((attendee) => attendee.email)
      .map((attendee) => ({
        email: attendee.email as string,
        name: attendee.displayName || null,
      })),
    joinUrl:
      item.hangoutLink ||
      item.conferenceData?.entryPoints?.find((entry) => typeof entry.uri === 'string')?.uri ||
      null,
    webUrl: item.htmlLink || null,
  }));

  return {
    deltas,
    cursor: body.nextSyncToken || cursor,
    syncedAt: new Date(),
  };
};

const syncMicrosoftEvents = async (
  _cursor: string | null,
  since: Date
): Promise<ProviderSyncResult> => {
  const token = await getMicrosoftAccessToken();
  const organizerId = encodeURIComponent(process.env.MS_ORGANIZER_USER_ID as string);
  const url = new URL(`https://graph.microsoft.com/v1.0/users/${organizerId}/events`);
  url.searchParams.set('$select', 'id,subject,start,end,isCancelled,attendees,webLink,onlineMeeting,lastModifiedDateTime');
  url.searchParams.set('$filter', `lastModifiedDateTime ge ${since.toISOString()}`);

  const response = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
  await assertFetchOk(response, 'Microsoft sync');

  const body = (await response.json()) as {
    value?: Array<{
      id: string;
      isCancelled?: boolean;
      start?: { dateTime?: string };
      end?: { dateTime?: string };
      attendees?: Array<{ emailAddress?: { address?: string; name?: string } }>;
      webLink?: string;
      onlineMeeting?: { joinUrl?: string };
    }>;
  };

  const deltas: ExternalEventDelta[] = (body.value || []).map((event) => ({
    provider: 'microsoft',
    eventId: event.id,
    cancelled: !!event.isCancelled,
    startDate: parseMaybeDate(event.start?.dateTime),
    endDate: parseMaybeDate(event.end?.dateTime),
    attendees: (event.attendees || [])
      .filter((attendee) => attendee.emailAddress?.address)
      .map((attendee) => ({
        email: attendee.emailAddress?.address as string,
        name: attendee.emailAddress?.name || null,
      })),
    joinUrl: event.onlineMeeting?.joinUrl || null,
    webUrl: event.webLink || null,
  }));

  return {
    deltas,
    cursor: new Date().toISOString(),
    syncedAt: new Date(),
  };
};

export const pullProviderDeltas = async (
  provider: BookingExternalProvider,
  cursor: string | null,
  since: Date
) => {
  if (provider === 'google') return syncGoogleEvents(cursor, since);
  return syncMicrosoftEvents(cursor, since);
};
