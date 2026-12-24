/** How the admin reaches a customer. Accounts made by Telegram login have no real mailbox. */
export type Contact = { email: string; telegram_only?: boolean; telegram_username?: string | null };

export function contactLine(c: Contact): string {
  if (c.telegram_only) return c.telegram_username ? `Telegram · @${c.telegram_username}` : "Telegram";
  return c.email;
}

/** https://t.me/<username>, or null when there is no public username to open. */
export function telegramUrl(c: Contact): string | null {
  return c.telegram_username && /^[A-Za-z0-9_]{3,64}$/.test(c.telegram_username) ? `https://t.me/${c.telegram_username}` : null;
}
