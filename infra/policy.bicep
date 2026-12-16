// Guardrail: no new Log Analytics workspace may be created in chatterbox-rg.
// The one workspace Application Insights needs (cb-dev-logs, capped at 0.5 GB a day in main.bicep) is the only exception.
// Deploy at subscription scope:
//   az deployment sub create --subscription 6a88da8f-a3ab-49f5-92b7-097a0c5e2a39 -l eastus --name cb-policy --template-file infra/policy.bicep
targetScope = 'subscription'

param resourceGroupName string = 'chatterbox-rg'
param allowedWorkspaceName string = 'cb-dev-logs'

resource denyWorkspaces 'Microsoft.Authorization/policyDefinitions@2023-04-01' = {
  name: 'cb-deny-extra-log-analytics'
  properties: {
    displayName: 'ChatterBox: deny new Log Analytics workspaces'
    description: 'Refuses any Log Analytics workspace except the one Application Insights uses, so no surprise log ingestion bill can start.'
    policyType: 'Custom'
    mode: 'All'
    parameters: {
      allowedWorkspaceName: { type: 'String' }
    }
    policyRule: {
      if: {
        allOf: [
          { field: 'type', equals: 'Microsoft.OperationalInsights/workspaces' }
          { field: 'name', notEquals: '[parameters(\'allowedWorkspaceName\')]' }
        ]
      }
      then: { effect: 'deny' }
    }
  }
}

module assignment 'policy-assignment.bicep' = {
  name: 'cb-policy-assignment'
  scope: resourceGroup(resourceGroupName)
  params: {
    policyDefinitionId: denyWorkspaces.id
    allowedWorkspaceName: allowedWorkspaceName
  }
}
