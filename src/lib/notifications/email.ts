import nodemailer from 'nodemailer';

/**
 * Email delivery is intentionally fail-closed. Nodemailer's JSON transport
 * produces a message object but does not deliver mail to a real recipient.
 */
export function isEmailDeliveryConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS &&
      process.env.EMAIL_FROM?.trim(),
  );
}

function createTransporter() {
  if (!isEmailDeliveryConfigured()) return null;

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

async function sendEmail(message: Parameters<nodemailer.Transporter['sendMail']>[0], kind: string): Promise<boolean> {
  const transporter = createTransporter();
  if (!transporter) {
    console.error(`[Email] ${kind} delivery unavailable: SMTP configuration is incomplete`);
    return false;
  }

  try {
    const info = await transporter.sendMail(message);
    console.log(`[Email] ${kind} delivery accepted by SMTP. MessageId: ${info.messageId || 'unavailable'}`);
    return true;
  } catch {
    // Never include message content or verification/reset codes in logs.
    console.error(`[Email] ${kind} delivery failed`);
    return false;
  }
}

/**
 * Sends a background email containing the 6-digit verification code.
 */
export async function sendVerificationEmail(toEmail: string, code: string): Promise<boolean> {
  return sendEmail({
      from: process.env.EMAIL_FROM,
      to: toEmail,
      subject: 'Verify Your Email — SickleCare+',
      text: `Welcome to SickleCare+! Your email verification code is: ${code}. This code will expire in 15 minutes.`,
      html: `
        <div style="font-family: 'Inter', Roboto, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #E0E2EC; border-radius: 12px; background-color: #FFFFFF;">
          <h2 style="color: #006874; margin-top: 0;">Welcome to SickleCare+</h2>
          <p style="color: #44474E; font-size: 15px; line-height: 1.5;">
            Thank you for creating an account. Please use the verification code below to verify your email address:
          </p>
          <div style="background-color: #F0F4F8; border-radius: 8px; padding: 16px; text-align: center; margin: 20px 0;">
            <span style="font-size: 32px; font-weight: 700; letter-spacing: 6px; color: #001F24;">${code}</span>
          </div>
          <p style="color: #74777F; font-size: 13px;">
            This code will expire in 15 minutes. If you did not request this code, please ignore this email.
          </p>
        </div>
      `,
    }, 'verification');
}

/**
 * Sends an email containing the 6-digit password reset code.
 */
export async function sendPasswordResetEmail(toEmail: string, code: string): Promise<boolean> {
  return sendEmail({
      from: process.env.EMAIL_FROM,
      to: toEmail,
      subject: 'Reset Your Password — SickleCare+',
      text: `We received a request to reset your SickleCare+ password. Your reset code is: ${code}. This code will expire in 15 minutes. If you did not request this, you can ignore this email.`,
      html: `
        <div style="font-family: 'Inter', Roboto, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #E0E2EC; border-radius: 12px; background-color: #FFFFFF;">
          <h2 style="color: #006874; margin-top: 0;">Reset Your Password</h2>
          <p style="color: #44474E; font-size: 15px; line-height: 1.5;">
            We received a request to reset your SickleCare+ password. Use the code below to set a new password:
          </p>
          <div style="background-color: #F0F4F8; border-radius: 8px; padding: 16px; text-align: center; margin: 20px 0;">
            <span style="font-size: 32px; font-weight: 700; letter-spacing: 6px; color: #001F24;">${code}</span>
          </div>
          <p style="color: #74777F; font-size: 13px;">
            This code will expire in 15 minutes. If you did not request this, you can ignore this email — your password will not be changed.
          </p>
        </div>
      `,
    }, 'password reset');
}

/**
 * Sends a background welcome email once account creation is confirmed.
 * Includes the Discord community invite link when DISCORD_INVITE_URL is configured.
 * The Discord paragraph is omitted entirely when no invite URL is set so a fake link is never sent.
 */
export async function sendWelcomeEmail(toEmail: string, name: string): Promise<boolean> {
  try {
    if (!isEmailDeliveryConfigured()) {
      console.error('[Email] welcome delivery unavailable: SMTP configuration is incomplete');
      return false;
    }
    const fromAddress = process.env.EMAIL_FROM;
    const discordUrl = process.env.DISCORD_INVITE_URL?.trim();
    const firstName = name.trim().split(/\s+/)[0] || 'there';

    const subject = `Welcome to SickleCare+, ${firstName} — Your journey starts here`;

    const intro = [
      `Hi ${firstName},`,
      '',
      'Welcome to SickleCare+ — we\'re so glad you\'re here!',
      '',
      'Your account has been created successfully. You now have tools to track symptoms and hydration, manage medications, log crisis episodes, and reach your emergency contacts and care team when it matters most.',
    ];
    const communityLines = discordUrl
      ? [
          '',
          'But SickleCare+ is more than just an app — it\'s a community. Join our Discord server, where other warriors like you connect, share experiences, ask questions, and support one another every day. It\'s a safe space with people who truly get it.',
          '',
          `Join the community here: ${discordUrl}`,
        ]
      : [];
    const outro = ['', 'We\'re with you every step of the way.', '', 'Stay strong,', 'The SickleCare+ Team'];

    const communityHtml = discordUrl
      ? `
        <p style="color: #44474E; font-size: 15px; line-height: 1.5;">
          But SickleCare+ is more than just an app — it's a community. Join our Discord server, where other warriors like you connect, share experiences, ask questions, and support one another every day. It's a safe space with people who truly get it.
        </p>
        <div style="background-color: #F0F4F8; border-radius: 8px; padding: 16px; text-align: center; margin: 20px 0;">
          <a href="${discordUrl}" style="font-size: 16px; font-weight: 700; color: #006874; text-decoration: none;">Join the community on Discord</a>
        </div>`
      : '';

    const transporter = createTransporter();
    if (!transporter) return false;
    await transporter.sendMail({
      from: fromAddress,
      to: toEmail,
      subject,
      text: [...intro, ...communityLines, ...outro].join('\n'),
      html: `
        <div style="font-family: 'Inter', Roboto, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #E0E2EC; border-radius: 12px; background-color: #FFFFFF;">
          <h2 style="color: #006874; margin-top: 0;">Welcome to SickleCare+, ${firstName}!</h2>
          <p style="color: #44474E; font-size: 15px; line-height: 1.5;">
            Welcome to SickleCare+ — we're so glad you're here!
          </p>
          <p style="color: #44474E; font-size: 15px; line-height: 1.5;">
            Your account has been created successfully. You now have tools to track symptoms and hydration, manage medications, log crisis episodes, and reach your emergency contacts and care team when it matters most.
          </p>
          ${communityHtml}
          <p style="color: #44474E; font-size: 15px; line-height: 1.5;">We're with you every step of the way.</p>
          <p style="color: #44474E; font-size: 15px; line-height: 1.5;">Stay strong,<br/>The SickleCare+ Team</p>
        </div>
      `,
    });

    console.log('[Email] welcome delivery accepted by SMTP');
    return true;
  } catch {
    console.error('[Email] welcome delivery failed');
    return false;
  }
}
