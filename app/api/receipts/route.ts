import { NextRequest, NextResponse } from 'next/server';
import { google } from 'googleapis';
import { getOAuth2Client } from '@/lib/google-auth';

export async function GET(request: NextRequest) {
  try {
    // Get tokens from cookie
    const tokensCookie = request.cookies.get('google_tokens');

    if (!tokensCookie) {
      return NextResponse.json(
        { error: 'Not authenticated' },
        { status: 401 }
      );
    }

    const tokens = JSON.parse(tokensCookie.value);
    const oauth2Client = getOAuth2Client();
    oauth2Client.setCredentials(tokens);

    const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

    // Search for emails with "Kvittering" in subject or body - fetch ALL results with pagination
    let allMessages: any[] = [];
    let pageToken: string | undefined = undefined;

    do {
      const response = await gmail.users.messages.list({
        userId: 'me',
        q: 'Kvittering',
        maxResults: 500, // Max per page
        pageToken,
      });

      const messages = response.data.messages || [];
      allMessages = allMessages.concat(messages);
      pageToken = response.data.nextPageToken || undefined;
    } while (pageToken);

    const messages = allMessages;

    // Fetch full message details for each
    const receipts = await Promise.all(
      messages.map(async (message) => {
        const msg = await gmail.users.messages.get({
          userId: 'me',
          id: message.id!,
          format: 'full',
        });

        const headers = msg.data.payload?.headers || [];
        const subject = headers.find(h => h.name === 'Subject')?.value || '';
        const from = headers.find(h => h.name === 'From')?.value || '';
        const date = headers.find(h => h.name === 'Date')?.value || '';

        // Get email body
        let body = '';
        if (msg.data.payload?.body?.data) {
          body = Buffer.from(msg.data.payload.body.data, 'base64').toString();
        } else if (msg.data.payload?.parts) {
          const textPart = msg.data.payload.parts.find(
            part => part.mimeType === 'text/plain' || part.mimeType === 'text/html'
          );
          if (textPart?.body?.data) {
            body = Buffer.from(textPart.body.data, 'base64').toString();
          }
        }

        return {
          id: message.id,
          subject,
          from,
          date,
          body,
        };
      })
    );

    return NextResponse.json({ receipts });
  } catch (error) {
    console.error('Error fetching receipts:', error);
    return NextResponse.json(
      { error: 'Failed to fetch receipts' },
      { status: 500 }
    );
  }
}
