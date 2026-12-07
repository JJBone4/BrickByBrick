import { Resend } from 'resend'

// Until there's a verified sending domain, Resend's shared test address only delivers to the
// email the Resend account was created with. Anything it can't deliver is logged instead,
// so sign-up and password reset still work locally for any test account.
const FROM = process.env.EMAIL_FROM || 'onboarding@resend.dev'
const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null

interface Email {
  to: string
  subject: string
  text: string
  html: string
}

export async function sendEmail(email: Email): Promise<void> {
  if (resend) {
    const { error } = await resend.emails.send({ from: FROM, ...email })
    if (!error) return
    console.warn(`[email] Resend couldn't deliver to ${email.to}: ${error.message}`)
  }
  console.log(`[email] To: ${email.to}\n[email] Subject: ${email.subject}\n${email.text}\n`)
}

/** A one-button email: short message plus a link, for verification and password reset. */
export function actionEmail(to: string, subject: string, intro: string, buttonLabel: string, url: string): Email {
  return {
    to,
    subject,
    text: `${intro}\n\n${buttonLabel}: ${url}\n\nIf you didn't ask for this, you can ignore this email.`,
    html: `
      <div style="font-family: system-ui, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #111827">
        <p style="font-size: 16px; line-height: 1.5">${intro}</p>
        <p style="margin: 24px 0">
          <a href="${url}" style="background: #facc15; color: #111827; padding: 12px 20px; border-radius: 6px; font-weight: 600; text-decoration: none">${buttonLabel}</a>
        </p>
        <p style="font-size: 13px; color: #6b7280">If you didn't ask for this, you can ignore this email.</p>
      </div>`,
  }
}
