export const DEMO_ACCOUNT_MESSAGE =
  "This is a shared demo account, so this action is turned off. Create your own account to try it.";

/**
 * True if this email is the public demo login.
 * The address comes from DEMO_ACCOUNT_EMAIL, so it isn't written into the code.
 * Server-only: client components receive the answer as a prop.
 */
export function isDemoAccount(email: string | null | undefined) {
  const demoEmail = process.env.DEMO_ACCOUNT_EMAIL?.trim().toLowerCase();

  if (!demoEmail || !email) {
    return false;
  }

  return email.trim().toLowerCase() === demoEmail;
}