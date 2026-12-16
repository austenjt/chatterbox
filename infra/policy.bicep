// Guardrail: no Log Analytics workspace and no Application Insights may be created in chatterbox-rg,
// so no log ingestion bill can start. There are no exceptions.
// Deploy at subscription scope:
//   az deployment sub create --subscription 6a88da8f-a3ab-49f5-92b7-097a0c5e2a39 -l eastus --name cb-policy --template-file infra/policy.bicep
targetScope = 'subscription'

param resourceGroupName string = 'chatterbox-rg'

resource denyLogging 'Microsoft.Authorization/policyDefinitions@2023-04-01' = {
  name: 'cb-deny-extra-log-analytics'
  properties: {
    displayName: 'ChatterBox: deny Log Analytics and Application Insights'
    description: 'Refuses every Log Analytics workspace and Application Insights component, so no log ingestion bill can start.'
    policyType: 'Custom'
    mode: 'All'
    policyRule: {
      if: {
        field: 'type'
        in: [
          'Microsoft.OperationalInsights/workspaces'
          'Microsoft.Insights/components'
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
    policyDefinitionId: denyLogging.id
  }
}
