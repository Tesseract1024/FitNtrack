interface Rendered {
  subject: string;
  html: string;
  text: string;
}

const escape = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

function layout(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f4f5f7;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1f2933">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
    <table role="presentation" width="560" cellspacing="0" cellpadding="0" style="background:#ffffff;border-radius:12px;padding:32px">
      <tr><td>
        <h1 style="margin:0 0 16px;font-size:22px">${escape(title)}</h1>
        ${bodyHtml}
        <p style="margin:32px 0 0;font-size:12px;color:#7b8794">Fit N Track &middot; This is an automated message, please do not reply.</p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}

function button(link: string, label: string): string {
  return `<p style="margin:24px 0"><a href="${escape(link)}" style="display:inline-block;padding:12px 20px;background:#111827;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600">${escape(label)}</a></p>
<p style="font-size:13px;color:#52606d">If the button does not work, copy this link into your browser:<br><a href="${escape(link)}" style="color:#2563eb">${escape(link)}</a></p>`;
}

export function inviteEmail(p: { fullName: string; link: string; expiresAt: Date }): Rendered {
  const when = p.expiresAt.toUTCString();
  return {
    subject: 'You have been invited to Fit N Track',
    html: layout(
      'Welcome to Fit N Track',
      `<p>Hi ${escape(p.fullName)},</p>
<p>Your coach has created your account. Choose a username and password to get started.</p>
${button(p.link, 'Set up my account')}
<p style="font-size:13px;color:#52606d">This link expires on ${escape(when)}.</p>`,
    ),
    text: `Hi ${p.fullName},\n\nYour coach has created your Fit N Track account. Set up your username and password here:\n${p.link}\n\nThis link expires on ${when}.`,
  };
}

export function passwordResetEmail(p: { fullName: string; link: string; expiresAt: Date }): Rendered {
  const when = p.expiresAt.toUTCString();
  return {
    subject: 'Reset your Fit N Track password',
    html: layout(
      'Reset your password',
      `<p>Hi ${escape(p.fullName)},</p>
<p>We received a request to reset your password. If this was not you, you can ignore this email.</p>
${button(p.link, 'Choose a new password')}
<p style="font-size:13px;color:#52606d">This link expires on ${escape(when)}.</p>`,
    ),
    text: `Hi ${p.fullName},\n\nReset your Fit N Track password here:\n${p.link}\n\nThis link expires on ${when}. If you did not request this, ignore this email.`,
  };
}

export function temporaryPasswordEmail(p: { fullName: string; link: string; password: string }): Rendered {
  return {
    subject: 'Your Fit N Track password has been reset',
    html: layout(
      'Your password was reset',
      `<p>Hi ${escape(p.fullName)},</p>
<p>Your coach has reset your password. Use this temporary password to sign in, then change it from your profile:</p>
<p style="font-size:18px;font-weight:700;letter-spacing:1px;background:#f4f5f7;padding:12px;border-radius:8px;display:inline-block">${escape(p.password)}</p>
${button(p.link, 'Sign in')}`,
    ),
    text: `Hi ${p.fullName},\n\nYour coach has reset your password. Temporary password: ${p.password}\nSign in at ${p.link} and change it from your profile.`,
  };
}
