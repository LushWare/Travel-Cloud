function readEnv() {
  return {
    accessToken: globalThis.__monolithEnv["notification-service"].WHATSAPP_ACCESS_TOKEN || '',
    phoneNumberId: globalThis.__monolithEnv["notification-service"].WHATSAPP_PHONE_NUMBER_ID || '',
    businessAccountId: globalThis.__monolithEnv["notification-service"].WHATSAPP_BUSINESS_ACCOUNT_ID || '',
    appSecret: globalThis.__monolithEnv["notification-service"].WHATSAPP_APP_SECRET || '',
    verifyToken: globalThis.__monolithEnv["notification-service"].WHATSAPP_VERIFY_TOKEN || '',
    apiVersion: globalThis.__monolithEnv["notification-service"].WHATSAPP_API_VERSION || 'v23.0',
  };
}

export const isWhatsappConfigured = () => {
  const { accessToken, phoneNumberId } = readEnv();
  return Boolean(accessToken && phoneNumberId);
};

export default readEnv;
