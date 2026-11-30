export interface NotificationDeliveryProvider {
  channel: 'email' | 'whatsapp' | 'push';
  send(input: {
    recipient: string;
    subject: string;
    body: string;
  }): Promise<{ providerMessageId: string }>;
}

export type ProviderStatus =
  | { configured: false; mode: 'development'; reason: string }
  | { configured: true; mode: 'provider'; reason: null };

export function createUnavailableProvider(channel: 'email' | 'whatsapp' | 'push'): {
  provider: NotificationDeliveryProvider;
  status: ProviderStatus;
} {
  return {
    status: {
      configured: false,
      mode: 'development',
      reason: `${channel} delivery credentials are not configured.`,
    },
    provider: {
      channel,
      async send() {
        throw new Error(`${channel}_provider_not_configured`);
      },
    },
  };
}
