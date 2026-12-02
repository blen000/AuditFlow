import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import crypto from 'crypto';
import { cookies } from 'next/headers';
import { signToken, setAuthCookies, sessionEndReason, endSession, REFRESH_TOKEN_EXPIRY_DAYS } from '@/lib/serverAuth';
import { isPasswordExpired } from '@/lib/passwordUtils';
import { logger } from '@/lib/logger';

/**
 * Rotates the refresh token and issues a new access token. The browser calls this
 * periodically while the user is active, so an active session never runs out.
 */
export async function POST() {
  try {
    const ck = await cookies();
    const refreshToken = ck.get('__Secure-auth_refresh')?.value;

    if (!refreshToken) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const session = await prisma.session.findUnique({
      where: { refreshToken },
      include: { user: true }
    });
    if (!session) {
      return NextResponse.json({ success: false, error: 'Session expired' }, { status: 401 });
    }

    // Same rules as every other request: an idle, expired or deactivated session
    // cannot be revived by refreshing it.
    const endReason = sessionEndReason(session);
    if (endReason) {
      await endSession(session, endReason);
      return NextResponse.json({ success: false, error: 'Session expired' }, { status: 401 });
    }

    const newRefreshToken = crypto.randomBytes(32).toString('hex');
    const newCsrfToken = crypto.randomBytes(32).toString('hex');

    // Rotate only if the token is still the one we read, so two refreshes racing
    // with the same token cannot both succeed.
    const { count } = await prisma.session.updateMany({
      where: { id: session.id, refreshToken },
      data: {
        refreshToken: newRefreshToken,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000),
        lastActiveAt: new Date(),
      }
    });
    if (count === 0) {
      return NextResponse.json({ success: false, error: 'Session already refreshed' }, { status: 409 });
    }

    const needsPasswordChange = session.user.requirePasswordChange || isPasswordExpired(session.user.passwordLastChanged);

    const accessToken = signToken({
      userId: session.userId,
      sessionId: session.id,
      csrfToken: newCsrfToken,
      requirePasswordChange: needsPasswordChange
    });

    const res = NextResponse.json({ success: true });
    setAuthCookies(res, accessToken, newRefreshToken);
    return res;
  } catch (error) {
    logger.error({ err: error }, 'Refresh token error');
    return NextResponse.json({ success: false, error: 'Internal Server Error' }, { status: 500 });
  }
}
