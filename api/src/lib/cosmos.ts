import { CosmosClient, Database } from '@azure/cosmos';
import { DefaultAzureCredential } from '@azure/identity';

let database: Database | undefined;

/** Singleton client. Signs in with Entra: your `az login` locally, managed identity in Azure. */
export function db(): Database {
  if (!database) {
    const endpoint = process.env.COSMOS_ENDPOINT;
    if (!endpoint) throw new Error('COSMOS_ENDPOINT must be set');
    // COSMOS_TENANT_ID pins local sign-in to the subscription's tenant, whatever the az default is.
    const tenantId = process.env.COSMOS_TENANT_ID;
    const client = new CosmosClient({
      endpoint,
      aadCredentials: new DefaultAzureCredential(tenantId ? { tenantId } : {}),
    });
    database = client.database(process.env.COSMOS_DATABASE ?? 'chatterbox');
  }
  return database;
}
