export const environment = {
  // Local dev: ng serve proxies /api to the Functions host. Set the Function App URL for production.
  apiBaseUrl: 'http://localhost:7072/api',
  msal: {
    // Public identifiers of the ChatterBox External ID app registration (not secrets).
    clientId: '55d73195-c930-4dbd-80f7-b910f444acf6',
    tenantSubdomain: 'chatterboxim',
    tenantId: '277b86a7-439c-46e4-83b0-5408b3d505ad',
  },
};
