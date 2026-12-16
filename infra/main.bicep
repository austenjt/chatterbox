targetScope = 'resourceGroup'

@description('Short environment name, e.g. dev or prod')
param environmentName string
param location string = resourceGroup().location
param cosmosAccountName string = 'chatterboxim-cosmos'
param entraTenantSubdomain string = 'chatterboxim'
param entraTenantId string = '277b86a7-439c-46e4-83b0-5408b3d505ad'
param entraClientId string = '55d73195-c930-4dbd-80f7-b910f444acf6'

var token = toLower(uniqueString(subscription().id, resourceGroup().id, environmentName))
var prefix = 'cb-${environmentName}'

resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: '${prefix}-logs'
  location: location
  properties: { sku: { name: 'PerGB2018' }, retentionInDays: 30, workspaceCapping: { dailyQuotaGb: json('0.5') } }
}

resource appInsights 'Microsoft.Insights/components@2020-02-02' = {
  name: '${prefix}-ai'
  location: location
  kind: 'web'
  properties: { Application_Type: 'web', WorkspaceResourceId: logs.id }
}

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'cb${take(token, 20)}'
  location: location
  sku: { name: 'Standard_LRS' }
  kind: 'StorageV2'
  properties: { minimumTlsVersion: 'TLS1_2', allowBlobPublicAccess: false }
  resource blobs 'blobServices' = {
    name: 'default'
    resource deploy 'containers' = { name: 'app-package' }
    // Chat attachments: private, reached only through short-lived read links the API signs.
    resource attachments 'containers' = { name: 'attachments', properties: { publicAccess: 'None' } }
  }
  // Backstop for attachments: the API removes each file when it expires (30 days at most).
  resource lifecycle 'managementPolicies' = {
    name: 'default'
    properties: {
      policy: {
        rules: [
          {
            name: 'delete-old-attachments'
            enabled: true
            type: 'Lifecycle'
            definition: {
              filters: { blobTypes: ['blockBlob'], prefixMatch: ['attachments/'] }
              actions: { baseBlob: { delete: { daysAfterCreationGreaterThan: 31 } } }
            }
          }
        ]
      }
    }
  }
}

resource cosmos 'Microsoft.DocumentDB/databaseAccounts@2024-12-01-preview' = {
  name: cosmosAccountName
  location: location
  kind: 'GlobalDocumentDB'
  properties: {
    databaseAccountOfferType: 'Standard'
    capacityMode: 'Serverless'
    consistencyPolicy: { defaultConsistencyLevel: 'Session' }
    locations: [{ locationName: location, failoverPriority: 0 }]
    disableLocalAuth: true
    enableAutomaticFailover: true
  }
}

resource db 'Microsoft.DocumentDB/databaseAccounts/sqlDatabases@2024-11-15' = {
  parent: cosmos
  name: 'chatterbox'
  properties: { resource: { id: 'chatterbox' } }
}

var containers = [
  { name: 'users', pk: '/id' }
  { name: 'communities', pk: '/id' }
  { name: 'rooms', pk: '/communityId' }
  { name: 'messages', pk: '/roomId' }
  { name: 'memberships', pk: '/userId' }
  { name: 'leases', pk: '/id' }
  { name: 'previews', pk: '/id', ttl: -1 } // cached link previews; each item sets its own lifetime
  { name: 'limits', pk: '/id', ttl: -1 } // rate-limit counters, expiring by themselves
  { name: 'bans', pk: '/roomId' }
  { name: 'reports', pk: '/roomId' }
  { name: 'attachments', pk: '/roomId' } // chat files and each room's space used
]

resource cosmosContainers 'Microsoft.DocumentDB/databaseAccounts/sqlDatabases/containers@2024-11-15' = [for c in containers: {
  parent: db
  name: c.name
  properties: {
    // Cosmos now rejects an explicit null defaultTtl or indexingPolicy, so each is sent only when set.
    resource: union(
      { id: c.name, partitionKey: { paths: [c.pk], kind: 'Hash' } },
      contains(c, 'ttl') ? { defaultTtl: c.ttl } : {},
      c.name == 'messages' ? {
        indexingPolicy: {
          indexingMode: 'consistent'
          includedPaths: [{ path: '/*' }]
          excludedPaths: [{ path: '/text/?' }, { path: '/"_etag"/?' }]
        }
      } : {}
    )
  }
}]

resource signalr 'Microsoft.SignalRService/signalR@2024-03-01' = {
  name: '${prefix}-signalr-${take(token, 6)}'
  location: location
  sku: { name: 'Free_F1', capacity: 1 }
  kind: 'SignalR'
  properties: { features: [{ flag: 'ServiceMode', value: 'Serverless' }] }
}

resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: '${prefix}-id'
  location: location
}

resource plan 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: '${prefix}-plan'
  location: location
  kind: 'functionapp'
  sku: { name: 'FC1', tier: 'FlexConsumption' }
  properties: { reserved: true }
}

resource func 'Microsoft.Web/sites@2024-04-01' = {
  name: '${prefix}-api-${take(token, 6)}'
  location: location
  kind: 'functionapp,linux'
  tags: { 'azd-service-name': 'api' }
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${identity.id}': {} } }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    functionAppConfig: {
      deployment: {
        storage: {
          type: 'blobContainer'
          value: '${storage.properties.primaryEndpoints.blob}app-package'
          authentication: { type: 'UserAssignedIdentity', userAssignedIdentityResourceId: identity.id }
        }
      }
      scaleAndConcurrency: { maximumInstanceCount: 40, instanceMemoryMB: 2048 }
      runtime: { name: 'node', version: '22' }
    }
    siteConfig: {
      cors: { allowedOrigins: ['https://${swa.properties.defaultHostname}', 'https://chatterbox.im', 'https://www.chatterbox.im'] }
      appSettings: [
        { name: 'ENTRA_TENANT_SUBDOMAIN', value: entraTenantSubdomain }
        { name: 'ENTRA_TENANT_ID', value: entraTenantId }
        { name: 'ENTRA_CLIENT_ID', value: entraClientId }
        { name: 'AzureWebJobsStorage__accountName', value: storage.name }
        { name: 'AzureWebJobsStorage__credential', value: 'managedidentity' }
        { name: 'AzureWebJobsStorage__clientId', value: identity.properties.clientId }
        { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: appInsights.properties.ConnectionString }
        { name: 'COSMOS_ENDPOINT', value: cosmos.properties.documentEndpoint }
        { name: 'COSMOS_DATABASE', value: 'chatterbox' }
        { name: 'COSMOS__accountEndpoint', value: cosmos.properties.documentEndpoint }
        { name: 'COSMOS__credential', value: 'managedidentity' }
        { name: 'COSMOS__clientId', value: identity.properties.clientId }
        { name: 'CHANGEFEED_PREFIX', value: environmentName }
        { name: 'AZURE_CLIENT_ID', value: identity.properties.clientId }
        { name: 'AzureSignalRConnectionString', value: 'Endpoint=https://${signalr.properties.hostName};AuthType=azure.msi;ClientId=${identity.properties.clientId};Version=1.0;' }
      ]
    }
  }
}

// RBAC: storage blob owner, Cosmos data contributor, SignalR service owner
resource blobRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: storage
  name: guid(storage.id, identity.id, 'blob-owner')
  properties: {
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'b7e6dc6d-f1e8-4753-8033-0f276bb0955b')
  }
}

resource signalrRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: signalr
  name: guid(signalr.id, identity.id, 'signalr-owner')
  properties: {
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '7e4f1700-ea5a-4f59-8f37-079cfe29dce3')
  }
}

resource cosmosRole 'Microsoft.DocumentDB/databaseAccounts/sqlRoleAssignments@2024-11-15' = {
  parent: cosmos
  name: guid(cosmos.id, identity.id, 'data-contributor')
  properties: {
    principalId: identity.properties.principalId
    roleDefinitionId: '${cosmos.id}/sqlRoleDefinitions/00000000-0000-0000-0000-000000000002'
    scope: cosmos.id
  }
}

resource swa 'Microsoft.Web/staticSites@2024-04-01' = {
  name: '${prefix}-web-${take(token, 6)}'
  location: 'westus2'
  tags: { 'azd-service-name': 'web' }
  sku: { name: 'Free', tier: 'Free' }
  properties: {}
}

output apiUrl string = 'https://${func.properties.defaultHostName}'
output webUrl string = 'https://${swa.properties.defaultHostname}'
output cosmosEndpoint string = cosmos.properties.documentEndpoint
