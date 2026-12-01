'use strict';

// Local/Render test-only OTP delivery shim. It is inert unless explicitly enabled
// and the placeholder Resend key is in use, so it cannot silently suppress real mail.
if (process.env.OTP_TEST_MODE === 'true') {
  if (process.env.RESEND_API_KEY !== 'test-key-for-now') {
    throw new Error('OTP_TEST_MODE requires RESEND_API_KEY=test-key-for-now; refusing to bypass email delivery.');
  }

  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
    if (url !== 'https://api.resend.com/emails') return realFetch(input, init);

    let message;
    try {
      message = JSON.parse(init?.body);
    } catch {
      throw new Error('OTP test mode could not read the email payload.');
    }
    const match = /^Your verification code is (\d{6})\./m.exec(message.text || '');
    if (!Array.isArray(message.to) || !message.to[0] || !match) {
      throw new Error('OTP test mode received an unexpected email payload.');
    }

    console.log(`TEST OTP for ${message.to[0]}: ${match[1]}`);
    return { ok: true, status: 200 };
  };

  console.warn('OTP TEST MODE ENABLED: OTPs are printed to Render Logs; do not use with real users.');
}
