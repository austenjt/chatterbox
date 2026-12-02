export const environment = {
  // Production: the SPA calls the Function App directly (CORS).
  apiBaseUrl: 'https://cb-dev-api-d5proe.azurewebsites.net/api',
  msal: {
    // Public identifiers of the Chatterbox External ID app registration (not secrets).
    clientId: '55d73195-c930-4dbd-80f7-b910f444acf6',
    tenantSubdomain: 'chatterboxim',
    tenantId: '277b86a7-439c-46e4-83b0-5408b3d505ad',
  },
};
